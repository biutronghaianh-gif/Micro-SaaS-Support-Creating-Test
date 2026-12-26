import type { AnswerSource, ParseResult } from "@/lib/parser";
import type { ExamSnapshot } from "@/lib/shuffle";
import type { DraftQuestion, ExamDraft } from "./types";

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

export function draftFromParsed({ exam, unassigned }: ParseResult, fallbackTitle = ""): ExamDraft {
  return {
    title: exam.exam_meta.title ?? fallbackTitle,
    school: "",
    durationMinutes: exam.exam_meta.duration_minutes ?? DEFAULT_DURATION,
    notes: exam.exam_meta.detected_warnings.filter((w) => !ABOUT_QUESTIONS.test(w)),
    unassigned: unassigned.map((u) => u.text),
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
      explanation: q.explanation,
      warning: dropWarnings(q.warning, RECHECKED),
    })),
  };
}

// Lỗi khiến câu chưa thể đem trộn.
export function problemsOf(question: DraftQuestion): string[] {
  const problems: string[] = [];
  if (question.content.trim() === "") problems.push("Chưa có nội dung câu hỏi");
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
    explanation: null,
    warning: null,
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

export function toSnapshot(questions: readonly DraftQuestion[]): ExamSnapshot {
  return {
    groups: [],
    questions: questions.map((q, i) => ({
      id: q.id,
      groupId: null,
      orderIndex: i,
      content: q.content.trim(),
      questionType: "single_choice",
      shuffleOptions: q.shuffleOptions,
      options: q.options.map((o, position) => ({ position, ...o, content: o.content.trim() })),
    })),
  };
}
