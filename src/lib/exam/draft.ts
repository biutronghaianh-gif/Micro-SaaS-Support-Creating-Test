import type { AnswerSource, ParseResult } from "@/lib/parser";
import { PICK_VERSION, pickQuestions, planFor, type PlanCell } from "@/lib/pick";
import type { ExamSnapshot } from "@/lib/shuffle";
import { findRanges, isCloze, renumberPassage } from "@/lib/passage";
import type { DraftGroup, DraftQuestion, ExamDraft, QuestionPick } from "./types";

export const MAX_OPTIONS = 8;
const DEFAULT_DURATION = 45;

export const letterOf = (index: number) => String.fromCharCode(65 + index);

// Những lỗi mà problemsOf tự kiểm tra lại được, nên không cần giữ trong warning.
const RECHECKED =
  /^(?:chưa xác định được đáp án đúng|thiếu nội dung câu hỏi|có ít hơn 2 đáp án|có đáp án bị trống)$/iu;
const ABOUT_ANSWER = /^(?:có nhiều đáp án đúng|không xác định được đáp án)/iu;

function dropWarnings(warning: string | null, pattern: RegExp): string | null {
  const rest = (warning ?? "").split("; ").filter((w) => w !== "" && !pattern.test(w));
  const text = rest.join("; ");
  return text === "" ? null : text.charAt(0).toUpperCase() + text.slice(1);
}

// Cảnh báo về từng câu đã hiện ngay ở câu đó.
const ABOUT_QUESTIONS = /^(?:Câu \d|Tất cả \d+ câu)/u;

export function draftFromParsed(
  { exam, chapters, passages, unassigned }: ParseResult,
  fallbackTitle = "",
): ExamDraft {
  const groupAt = (index: number) => {
    const at = passages.findIndex((p) => p.from <= index && index <= p.to);
    return at < 0 ? null : `g${at + 1}`;
  };
  return {
    title: exam.exam_meta.title ?? fallbackTitle,
    school: "",
    durationMinutes: exam.exam_meta.duration_minutes ?? DEFAULT_DURATION,
    notes: exam.exam_meta.detected_warnings.filter((w) => !ABOUT_QUESTIONS.test(w)),
    // Chữ "HẾT" và đường kẻ thì mẫu in đã có.
    unassigned: unassigned.map((u) => u.text).filter((text) => !/^(?:[-–—=_*.\s]|hết|the end)*$/iu.test(text)),
    groups: passages.map((p, i) => {
      const numbered = p.numbers.map((number, k) => ({ number, content: exam.questions[p.from + k]!.content }));
      const numbers = new Map(p.numbers.map((number, k) => [number, p.from + k + 1]));
      return { id: `g${i + 1}`, passage: renumberPassage(p.text, numbers, isCloze(p.text, numbered)) };
    }),
    pick: null,
    questions: exam.questions.map((q, i) => ({
      id: `q${i + 1}`,
      content: q.content,
      options: q.options.map((o) => ({
        content: o.content,
        isCorrect: o.is_correct,
        isFixed: o.is_fixed,
      })),
      shuffleOptions: q.shuffle_options,
      difficulty: q.difficulty,
      chapter: chapters[i] ?? null,
      explanation: q.explanation,
      warning: dropWarnings(q.warning, RECHECKED),
      groupId: groupAt(i),
    })),
  };
}

// Lỗi khiến câu chưa thể đem trộn.
export function problemsOf(question: DraftQuestion): string[] {
  const problems: string[] = [];
  // Câu phát âm hay điền từ thường chỉ có đáp án, phần hỏi nằm ở lời dẫn chung.
  if (question.content.trim() === "" && question.groupId === null) problems.push("Chưa có nội dung câu hỏi");
  if (question.options.length < 2) problems.push("Cần ít nhất 2 đáp án");
  if (question.options.some((o) => o.content.trim() === "")) problems.push("Có đáp án bị trống");
  if (question.options.length > 0 && question.options.filter((o) => o.isCorrect).length !== 1) {
    problems.push("Chưa chọn đáp án đúng");
  }
  return problems;
}

export const needsReview = (q: DraftQuestion) => q.warning !== null || problemsOf(q).length > 0;

export function setCorrect(question: DraftQuestion, index: number): DraftQuestion {
  return {
    ...question,
    options: question.options.map((o, i) => ({ ...o, isCorrect: i === index })),
    warning: dropWarnings(question.warning, ABOUT_ANSWER),
  };
}

export function nextQuestionId(questions: readonly DraftQuestion[]): string {
  return `q${Math.max(0, ...questions.map((q) => Number(q.id.slice(1)))) + 1}`;
}

export function blankQuestion(questions: readonly DraftQuestion[]): DraftQuestion {
  return {
    id: nextQuestionId(questions),
    content: "",
    options: Array.from({ length: 4 }, () => ({ content: "", isCorrect: false, isFixed: false })),
    shuffleOptions: true,
    difficulty: null,
    chapter: null,
    explanation: null,
    warning: null,
    groupId: null,
  };
}

export interface AppliedKey {
  questions: DraftQuestion[];
  applied: number;
  // Số câu có trong bảng nhưng không dùng được: không có câu đó, thiếu chữ cái đó, hoặc ghi hai đáp án.
  skipped: number[];
}

// Ghép bảng đáp án theo số câu đang hiện trên màn hình.
export function applyAnswerKey(
  questions: readonly DraftQuestion[],
  key: Pick<AnswerSource, "letters" | "explanations">,
): AppliedKey {
  const skipped = [...key.letters.keys()].filter((n) => n < 1 || n > questions.length);
  let applied = 0;
  const updated = questions.map((question, i) => {
    const letters = [...(key.letters.get(i + 1) ?? [])];
    const explanation = question.explanation ?? key.explanations.get(i + 1) ?? null;
    const withExplanation = { ...question, explanation };
    if (letters.length === 0) return withExplanation;
    const index = letters[0]!.charCodeAt(0) - 65;
    if (letters.length > 1 || index >= question.options.length) {
      skipped.push(i + 1);
      return withExplanation;
    }
    applied++;
    return setCorrect(withExplanation, index);
  });
  return { questions: updated, applied, skipped: skipped.sort((a, b) => a - b) };
}

const numberOf = (id: string) => Number(id.slice(1));

// Đặt đoạn dùng chung cho câu from đến to, tính theo số đang hiện trên màn hình.
// id là null thì tạo đoạn mới.
export function setGroup(
  draft: ExamDraft,
  { id, passage, from, to }: { id: string | null; passage: string; from: number; to: number },
): ExamDraft {
  const groupId = id ?? `g${Math.max(0, ...draft.groups.map((g) => numberOf(g.id))) + 1}`;
  const group: DraftGroup = { id: groupId, passage };
  const questions = draft.questions.map((q, i) => {
    if (i + 1 >= from && i + 1 <= to) return { ...q, groupId };
    return q.groupId === groupId ? { ...q, groupId: null } : q;
  });
  const others = draft.groups.filter((g) => g.id !== groupId);
  // Đoạn bị lấy hết câu thì trả về phần chữ chưa dùng, để không mất nội dung.
  const isUsed = (g: DraftGroup) => questions.some((q) => q.groupId === g.id);
  return {
    ...draft,
    questions,
    groups: [...others.filter(isUsed), group],
    unassigned: [...draft.unassigned, ...others.filter((g) => !isUsed(g)).map((g) => g.passage)],
  };
}

export function removeGroup(draft: ExamDraft, id: string): ExamDraft {
  const removed = draft.groups.filter((g) => g.id === id).map((g) => g.passage);
  return {
    ...draft,
    questions: draft.questions.map((q) => (q.groupId === id ? { ...q, groupId: null } : q)),
    groups: draft.groups.filter((g) => g.id !== id),
    unassigned: [...draft.unassigned, ...removed],
  };
}

// Những câu được phép rút. Nhóm có một câu còn lỗi thì cả nhóm chưa rút được.
export function drawableQuestions(questions: readonly DraftQuestion[]): DraftQuestion[] {
  const blocked = questions.filter((q) => problemsOf(q).length > 0);
  const blockedGroups = new Set(blocked.map((q) => q.groupId).filter((id) => id !== null));
  return questions.filter((q) => !blocked.includes(q) && !(q.groupId !== null && blockedGroups.has(q.groupId)));
}

// Ném PickError khi ngân hàng không đủ câu.
export function drawQuestions(draft: ExamDraft, plan: readonly PlanCell[], seed: string): QuestionPick {
  const cells = plan.filter((cell) => cell.count > 0);
  return { version: PICK_VERSION, seed, plan: cells, ids: pickQuestions(drawableQuestions(draft.questions), cells, seed) };
}

// Đổi số câu của đề. Lấy đủ cả ngân hàng thì không cần rút, nên trả về null.
export function drawCount(draft: ExamDraft, count: number, newSeed: string): QuestionPick | null {
  if (count === draft.questions.length) return null;
  const plan = planFor(drawableQuestions(draft.questions), count, draft.pick?.plan);
  return drawQuestions(draft, plan, draft.pick?.seed ?? newSeed);
}

// Những câu sẽ được trộn và in.
export function chosenQuestions({ questions, pick }: Pick<ExamDraft, "questions" | "pick">): DraftQuestion[] {
  if (pick === null) return questions;
  const ids = new Set(pick.ids);
  return questions.filter((q) => ids.has(q.id));
}

export function toSnapshot(draft: Pick<ExamDraft, "questions" | "groups" | "pick">): ExamSnapshot {
  const { groups } = draft;
  const questions = chosenQuestions(draft);
  return {
    groups: groups.flatMap(({ id, passage }) => {
      const members = questions.filter((q) => q.groupId === id);
      if (members.length === 0) return [];
      // Bài điền từ phải giữ thứ tự câu theo thứ tự chỗ trống.
      const cloze = isCloze(passage, members.map((q) => ({ number: numberOf(q.id), content: q.content })));
      return [{ id, passage: passage.trim(), shuffleQuestions: !cloze }];
    }),
    questions: questions.map((q, i) => ({
      id: q.id,
      groupId: q.groupId,
      orderIndex: i,
      content: q.content.trim(),
      questionType: "single_choice",
      shuffleOptions: q.shuffleOptions,
      options: q.options.map((o, position) => ({ position, ...o, content: o.content.trim() })),
    })),
  };
}

// Đoạn dùng chung với số câu đổi theo thứ tự in của một mã đề.
export function printedPassage(snapshot: ExamSnapshot, groupId: string, order: readonly string[]): string {
  const passage = snapshot.groups.find((g) => g.id === groupId)?.passage ?? "";
  const members = snapshot.questions.filter((q) => q.groupId === groupId);
  const numbers = new Map(members.map((q) => [numberOf(q.id), order.indexOf(q.id) + 1]));
  const cloze = isCloze(passage, members.map((q) => ({ number: numberOf(q.id), content: q.content })));
  const printed = renumberPassage(passage, numbers, cloze);
  if (members.length < 2 || findRanges(passage).length > 0) return printed;
  // Sau khi trộn, câu ngay sau nhóm có thể không dùng đoạn này, nên phải ghi rõ.
  const at = [...numbers.values()];
  return `(Câu ${Math.min(...at)}–${Math.max(...at)}) ${printed}`;
}
