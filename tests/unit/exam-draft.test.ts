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
  removeGroup,
  setCorrect,
  setGroup,
  toSnapshot,
} from "@/lib/exam/draft";
import { SAMPLES } from "@/lib/exam/samples";
import type { ExamDraft } from "@/lib/exam/types";
import { parseExam, readAnswers } from "@/lib/parser";
import { sameData } from "@/lib/same-data";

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
  saved: { examId: "e1", updatedAt: null, dirty: true },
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
    const batch = createBatch(toSnapshot(draft), config);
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
    const draft = informatics();
    const lastOptions = (keepFixed: boolean) => {
      const batch = createBatch(toSnapshot(draft), { ...config, keepFixed, count: 8 });
      return batch.variants.map(
        (v) => printedQuestions(batch, v.code).find((q) => q.id === "q3")!.options[3],
      );
    };
    expect(new Set(lastOptions(true))).toEqual(new Set(["Tất cả các đáp án trên đều đúng"]));
    expect(new Set(lastOptions(false)).size).toBeGreaterThan(1);
  });

  it("xuất bảng đáp án có cột cho từng mã", () => {
    const batch = createBatch(toSnapshot(informatics()), config);
    const lines = toCsv(answerMatrix(batch.variants)).split("\r\n");
    expect(lines[0]).toBe("\uFEFFCâu,101,102,103,104");
    expect(lines).toHaveLength(6);
  });
});

describe("đoạn dùng chung", () => {
  const options = "\n*A. a\nB. b\nC. c\nD. d";
  const items = (from: number, to: number, content = (n: number) => `Hỏi ${n}`) =>
    Array.from({ length: to - from + 1 }, (_, i) => `Câu ${from + i}: ${content(from + i)}${options}`).join("\n");
  const READING = "Read the following passage and answer questions 3 to 5.\nHa Noi is old.";
  const CLOZE = "Read the passage and mark A, B, C or D for the blanks from 6 to 8.\nI (6) ___ up, (7) ___ out and (8) ___ in (1999).";
  const text = `${items(1, 2)}\n${READING}\n${items(3, 5)}\n${CLOZE}\n${items(6, 8, () => "")}\n${items(9, 10)}`;

  it("đi cùng các câu của mình, số câu trong đoạn đổi theo từng mã", () => {
    const draft = read(text);
    expect(draft.questions.map((q) => q.groupId)).toEqual([null, null, "g1", "g1", "g1", "g2", "g2", "g2", null, null]);
    expect(draft.questions.some(needsReview)).toBe(false);
    const batch = createBatch(toSnapshot(draft), { ...config, count: 8 });
    for (const { code } of batch.variants) {
      const printed = printedQuestions(batch, code);
      const reading = printed.findIndex((q) => q.passage?.includes("Ha Noi"));
      const cloze = printed.findIndex((q) => q.passage?.includes("blanks"));
      expect(printed.filter((q) => q.passage !== null)).toHaveLength(2);
      expect(printed.slice(reading, reading + 3).map((q) => q.id).sort()).toEqual(["q3", "q4", "q5"]);
      expect(printed[reading]!.passage).toContain(`questions ${reading + 1} to ${reading + 3}.`);
      expect(printed.slice(cloze, cloze + 3).map((q) => q.id)).toEqual(["q6", "q7", "q8"]);
      const n = cloze + 1;
      expect(printed[cloze]!.passage).toContain(`from ${n} to ${n + 2}.`);
      expect(printed[cloze]!.passage).toContain(`I (${n}) ___ up, (${n + 1}) ___ out and (${n + 2}) ___ in (1999)`);
    }
  });

  it("đề đánh số lại từ 1 ở phần sau vẫn ra đúng số câu", () => {
    const part2 = `PHẦN II\nRead the text and answer questions 1 to 2.\n${items(1, 2)}`;
    const draft = read(`${items(1, 3)}\n${part2}`);
    expect(draft.groups[0]!.passage).toContain("questions 4 to 5");
  });

  it("đoạn văn đánh số ý (1), (2) không bị coi là bài điền từ", () => {
    const draft = read(`Read the text and answer questions 1 to 2.\n(1) One. (2) Two.\n${items(1, 2)}\n${items(3, 6)}`);
    const batch = createBatch(toSnapshot(draft), config);
    expect(batch.snapshot.groups[0]!.shuffleQuestions).toBe(true);
    for (const { code } of batch.variants) {
      expect(printedQuestions(batch, code).find((q) => q.passage)!.passage).toContain("(1) One. (2) Two.");
    }
  });

  it("đoạn không ghi khoảng câu thì mẫu in ghi thêm", () => {
    const draft = read(`Read the text.\nHa Noi is old.\n${items(1, 2)}`);
    const batch = createBatch(toSnapshot(draft), config);
    expect(printedQuestions(batch, "101")[0]!.passage).toBe("(Câu 1–2) Read the text.\nHa Noi is old.");
  });

  it("đổi câu dùng đoạn, bỏ đoạn mà không mất chữ", () => {
    const draft = read(text);
    const moved = setGroup(draft, { id: null, passage: "Mới", from: 3, to: 5 });
    expect(moved.groups.map((g) => g.id)).toEqual(["g2", "g3"]);
    expect(moved.unassigned.at(-1)).toContain("Ha Noi");
    const removed = removeGroup(moved, "g3");
    expect(removed.questions[2]!.groupId).toBeNull();
    expect(removed.unassigned.at(-1)).toBe("Mới");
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

describe("lưu lên tài khoản", () => {
  const draft = informatics();
  const saved = (state: Workspace) =>
    reducer(state, {
      type: "saved",
      from: state.saved.examId,
      examId: state.saved.examId,
      updatedAt: "t1",
      draft: state.draft!,
      batch: state.batch,
    });

  it("sửa đề sau khi lưu thì cần lưu lại, chuyển bước thì không", () => {
    const state = saved(start(draft));
    expect(state.saved).toEqual({ examId: "e1", updatedAt: "t1", dirty: false });
    expect(reducer(state, { type: "go", step: 1 }).saved.dirty).toBe(false);
    expect(reducer(state, { type: "add" }).saved).toEqual({ examId: "e1", updatedAt: "t1", dirty: true });
  });

  it("sửa trong lúc đang lưu thì vẫn còn thay đổi chưa lưu", () => {
    const edited = reducer(start(draft), { type: "add" });
    const state = reducer(edited, { type: "saved", from: "e1", examId: "e1", updatedAt: "t1", draft, batch: null });
    expect(state.saved).toEqual({ examId: "e1", updatedAt: "t1", dirty: true });
  });

  it("tải đề khác trong lúc đang lưu thì đề mới không nhận nhầm bản lưu cũ", () => {
    const other = reducer(start(draft), { type: "load", draft: read(EXAM) });
    const state = reducer(other, { type: "saved", from: "e1", examId: "e1", updatedAt: "t1", draft, batch: null });
    expect(state).toBe(other);
  });
});

it("sameData bỏ qua thứ tự khóa nhưng không bỏ qua khác biệt", () => {
  expect(sameData({ a: 1, b: [{ c: null, d: 2 }] }, { b: [{ d: 2, c: null }], a: 1 })).toBe(true);
  expect(sameData([1, 2], [2, 1])).toBe(false);
  expect(sameData({ a: undefined }, { b: undefined })).toBe(false);
  expect(sameData({ a: 1 }, { a: 1, b: 2 })).toBe(false);
});
