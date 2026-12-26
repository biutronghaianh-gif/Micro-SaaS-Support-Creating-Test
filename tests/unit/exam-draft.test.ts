import { describe, expect, it } from "vitest";
import { reducer, type Workspace } from "@/hooks/use-workspace";
import { answerMatrix, toCsv } from "@/lib/answer-key";
import { createBatch, DEFAULT_CONFIG, printedQuestions } from "@/lib/exam/batch";
import {
  applyAnswerKey,
  blankQuestion,
  draftFromParsed,
  needsReview,
  problemsOf,
  setCorrect,
  toSnapshot,
} from "@/lib/exam/draft";
import { SAMPLES } from "@/lib/exam/samples";
import type { ExamDraft } from "@/lib/exam/types";
import { parseExam, readAnswers } from "@/lib/parser";

const read = (text: string) => draftFromParsed(parseExam(text));
const config = { ...DEFAULT_CONFIG, seed: "TD-TEST" };
const informatics = () => read(SAMPLES[1].text);

const EXAM = `Câu 1: Một?
A. a
B. b
C. c
D. d
Câu 2: Hai?
A. a
B. b
C. c
D. d`;

const letters = (draft: Pick<ExamDraft, "questions">) =>
  draft.questions.map((q) => q.options.findIndex((o) => o.isCorrect));

const start = (draft: ExamDraft): Workspace => ({
  step: 2,
  draft,
  config,
  batch: null,
  shuffleError: null,
});

describe("draftFromParsed", () => {
  it("đọc đề mẫu, giữ tên đề, thời gian và đáp án cố định", () => {
    const draft = informatics();
    expect(draft.title).toContain("Tin học đại cương");
    expect(draft.durationMinutes).toBe(15);
    expect(letters(draft)).toEqual([1, 1, 3, 2, 1]);
    expect(draft.questions[2]!.options.map((o) => o.isFixed)).toEqual([false, false, false, true]);
    expect(draft.questions.some(needsReview)).toBe(false);
  });

  it("câu thiếu đáp án chỉ báo một lần và hết báo khi đã chọn", () => {
    const draft = read(EXAM);
    const question = draft.questions[0]!;
    expect(draft.notes).toEqual([]);
    expect(question.warning).toBeNull();
    expect(problemsOf(question)).toEqual(["Chưa chọn đáp án đúng"]);
    expect(needsReview(setCorrect(question, 2))).toBe(false);
  });

  it("giữ cảnh báo đáp án mâu thuẫn đến khi giáo viên chọn", () => {
    const question = read(`Câu 1: Một?\n*A. a\nB. b\nĐáp án: B`).questions[0]!;
    expect(question.warning).toMatch(/nhiều đáp án đúng/);
    expect(setCorrect(question, 1).warning).toBeNull();
  });
});

describe("applyAnswerKey", () => {
  it("ghép theo số câu và báo những câu không ghép được", () => {
    const { questions } = read(EXAM);
    const result = applyAnswerKey(questions, readAnswers("1.B 2.E 9.A"));
    expect(letters(result)).toEqual([1, -1]);
    expect(result).toMatchObject({ applied: 1, skipped: [2, 9] });
  });
});

describe("createBatch", () => {
  it("bảng đáp án khớp với nội dung được in của từng mã", () => {
    const draft = informatics();
    const batch = createBatch(toSnapshot(draft.questions), config);
    expect(batch.variants.map((v) => v.code)).toEqual(["101", "102", "103", "104"]);
    for (const variant of batch.variants) {
      printedQuestions(batch, variant.code).forEach((printed, i) => {
        const source = draft.questions.find((q) => q.id === printed.id)!;
        const answer = variant.answerKey[i + 1]!.charCodeAt(0) - 65;
        expect(printed.options[answer]).toBe(source.options.find((o) => o.isCorrect)!.content);
      });
    }
  });

  it("tắt giữ cố định thì đáp án đã ghim được đảo", () => {
    const { questions } = informatics();
    const lastOptions = (keepFixed: boolean) => {
      const batch = createBatch(toSnapshot(questions), { ...config, keepFixed, count: 8 });
      return batch.variants.map(
        (v) => printedQuestions(batch, v.code).find((q) => q.id === "q3")!.options[3],
      );
    };
    expect(new Set(lastOptions(true))).toEqual(new Set(["Tất cả các đáp án trên đều đúng"]));
    expect(new Set(lastOptions(false)).size).toBeGreaterThan(1);
  });

  it("xuất bảng đáp án có cột cho từng mã", () => {
    const batch = createBatch(toSnapshot(informatics().questions), config);
    const lines = toCsv(answerMatrix(batch.variants)).split("\r\n");
    expect(lines[0]).toBe("\uFEFFCâu,101,102,103,104");
    expect(lines).toHaveLength(6);
  });
});

describe("reducer", () => {
  it("sửa đề hay đổi cấu hình sau khi trộn không làm đổi câu hỏi của bộ mã đã có", () => {
    const shuffled = reducer(start(informatics()), { type: "go", step: 3 });
    const edited = reducer(shuffled, {
      type: "question",
      id: "q1",
      update: (q) => setCorrect({ ...q, content: "Đã sửa" }, 0),
    });
    expect(edited.batch).toBe(shuffled.batch);
    expect(reducer(edited, { type: "go", step: 3 }).batch).toBe(shuffled.batch);

    const more = reducer(edited, { type: "config", patch: { count: 6 } });
    expect(more.batch!.variants).toHaveLength(6);
    expect(more.batch!.variants.slice(0, 4)).toEqual(shuffled.batch!.variants);

    const again = reducer(more, { type: "reshuffle", seed: "TD-2" });
    expect(again.batch!.snapshot.questions[0]!.content).toBe("Đã sửa");
  });

  it("chưa trộn khi còn câu thiếu đáp án", () => {
    const state = reducer(start(read(EXAM)), { type: "go", step: 3 });
    expect(state).toMatchObject({ step: 3, batch: null, shuffleError: null });
    expect(reducer(state, { type: "config", patch: { count: 2 } }).shuffleError).toBeNull();
  });

  it("báo lỗi khi đề quá ngắn so với số mã đề", () => {
    const draft = read("Câu 1: Một?\n*A. a\nB. b");
    const state = reducer(start(draft), { type: "go", step: 3 });
    expect(state.shuffleError).toMatch(/tối đa 2 mã/);
  });

  it("hoàn tác xóa đưa câu về đúng chỗ, câu mới không trùng id", () => {
    const state = start(informatics());
    const question = state.draft!.questions[1]!;
    const removed = reducer(state, { type: "remove", id: question.id });
    expect(reducer(removed, { type: "insert", question, index: 1 }).draft).toEqual(state.draft);
    expect(blankQuestion(removed.draft!.questions).id).toBe("q6");
  });
});
