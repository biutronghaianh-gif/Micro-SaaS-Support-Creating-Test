import { movableSegments } from "./options";
import { createRandom, shuffled } from "./random";
import type {
  CodedVariant,
  ExamSnapshot,
  ShuffleSettings,
  SnapshotQuestion,
  Variant,
} from "./types";

// Lưu vào shuffle_batches.algo_version. Tăng lên mỗi khi cùng một seed cho ra kết quả khác.
export const ALGO_VERSION = 1;

// Số phương án thử cho mỗi mã đề để chọn phương án ít trùng đáp án nhất.
const CANDIDATES = 20;
const MAX_ATTEMPTS = 20_000;

export class ShuffleError extends Error {
  override name = "ShuffleError";
}

interface Block {
  shuffleInside: boolean;
  questions: SnapshotQuestion[];
}

interface PreparedExam {
  blocks: Block[];
  // Theo id câu hỏi.
  segments: Map<string, number[][]>;
}

function prepare(exam: ExamSnapshot, settings: ShuffleSettings): PreparedExam {
  if (exam.questions.length === 0) throw new ShuffleError("Đề chưa có câu hỏi nào.");

  const groups = new Map(exam.groups.map((g) => [g.id, g]));
  const blocks = new Map<string, Block>();
  const segments = new Map<string, number[][]>();

  // Sắp xếp lại từ đầu để kết quả không phụ thuộc thứ tự database trả về.
  const questions = exam.questions
    .map((q) => ({ ...q, options: [...q.options].sort((a, b) => a.position - b.position) }))
    .sort((a, b) => a.orderIndex - b.orderIndex);

  questions.forEach((q, i) => {
    const name = `Câu ${i + 1}`;
    if (segments.has(q.id)) throw new ShuffleError(`${name} bị trùng id.`);
    if (q.questionType !== "single_choice") {
      throw new ShuffleError(`${name} không phải câu một lựa chọn, hiện chưa trộn được.`);
    }
    if (q.options.length < 2) throw new ShuffleError(`${name} cần ít nhất 2 đáp án.`);
    if (q.options.some((o, p) => o.position !== p)) {
      throw new ShuffleError(`${name} có vị trí đáp án không liên tục.`);
    }
    if (q.options.filter((o) => o.isCorrect).length !== 1) {
      throw new ShuffleError(`${name} phải có đúng một đáp án đúng.`);
    }

    segments.set(
      q.id,
      settings.shuffleOptions && q.shuffleOptions ? movableSegments(q.options) : [],
    );

    // Câu chung đoạn văn đi thành một khối, đứng ở chỗ câu đầu tiên của nhóm.
    const group = q.groupId === null ? null : groups.get(q.groupId);
    if (group === undefined) throw new ShuffleError(`${name} thuộc một nhóm không tồn tại.`);
    const key = group ? `group:${group.id}` : `question:${q.id}`;
    const block = blocks.get(key);
    if (block) block.questions.push(q);
    else blocks.set(key, { shuffleInside: group?.shuffleQuestions ?? false, questions: [q] });
  });

  return { blocks: [...blocks.values()], segments };
}

function build(exam: PreparedExam, settings: ShuffleSettings, seed: string): Variant {
  // Mỗi việc có dòng số ngẫu nhiên riêng, nên sửa một câu không làm đổi cách đảo câu khác.
  const order = createRandom(`${seed}|order`);
  const blocks = settings.shuffleQuestions ? shuffled(exam.blocks, order) : exam.blocks;
  const questions = blocks.flatMap((b) =>
    settings.shuffleQuestions && b.shuffleInside ? shuffled(b.questions, order) : b.questions,
  );

  const answerKey: Record<string, string> = {};
  const layout = questions.map((q, i) => {
    const random = createRandom(`${seed}|options|${q.id}`);
    const options = q.options.map((o) => o.position);
    for (const segment of exam.segments.get(q.id)!) {
      const moved = shuffled(segment, random);
      segment.forEach((position, k) => (options[position] = moved[k]!));
    }
    const correct = options.findIndex((position) => q.options[position]!.isCorrect);
    answerKey[i + 1] = String.fromCharCode(65 + correct);
    return { questionId: q.id, options };
  });

  return { seed, layout, answerKey };
}

const factorial = (n: number): number => (n < 2 ? 1 : n * factorial(n - 1));

// Số cách trộn khác nhau của đề. Có thể là Infinity với đề rất dài.
function countArrangements(exam: PreparedExam, settings: ShuffleSettings): number {
  let count = settings.shuffleQuestions ? factorial(exam.blocks.length) : 1;
  if (settings.shuffleQuestions) {
    for (const b of exam.blocks) if (b.shuffleInside) count *= factorial(b.questions.length);
  }
  for (const segments of exam.segments.values()) {
    for (const s of segments) count *= factorial(s.length);
  }
  return count;
}

// Số câu mà học sinh chép nguyên chữ cái từ mã đề kia vẫn đúng.
export function sharedAnswers(a: Variant, b: Variant): number {
  return Object.keys(a.answerKey).filter((n) => a.answerKey[n] === b.answerKey[n]).length;
}

// Tạo lại đúng một mã đề từ snapshot và seed đã lưu.
export function shuffleExam(exam: ExamSnapshot, settings: ShuffleSettings, seed: string): Variant {
  return build(prepare(exam, settings), settings, seed);
}

// Tạo cả đợt mã đề. Cùng batchSeed và codes thì kết quả luôn như nhau.
export function createVariants(
  exam: ExamSnapshot,
  settings: ShuffleSettings,
  codes: readonly string[],
  batchSeed: string,
): CodedVariant[] {
  if (new Set(codes).size !== codes.length) throw new ShuffleError("Mã đề bị trùng.");

  const prepared = prepare(exam, settings);
  const possible = countArrangements(prepared, settings);
  if (possible < codes.length) {
    throw new ShuffleError(`Đề này chỉ trộn được tối đa ${possible} mã khác nhau.`);
  }

  const variants: CodedVariant[] = [];
  const used = new Set<string>();

  for (const code of codes) {
    let best: Variant | undefined;
    let bestScore = Infinity;

    for (let i = 0; i < CANDIDATES || (!best && i < MAX_ATTEMPTS); i++) {
      const candidate = build(prepared, settings, `${batchSeed}:${code}:${i}`);
      if (used.has(JSON.stringify(candidate.layout))) continue;
      const score = Math.max(0, ...variants.map((v) => sharedAnswers(v, candidate)));
      if (score < bestScore) {
        best = candidate;
        bestScore = score;
      }
      if (score === 0) break;
    }

    if (!best) throw new ShuffleError(`Không tạo được mã đề ${code} khác các mã trước.`);
    used.add(JSON.stringify(best.layout));
    variants.push({ code, ...best });
  }
  return variants;
}
