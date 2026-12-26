import { ALGO_VERSION, createVariants, type ExamSnapshot } from "@/lib/shuffle";
import { printedPassage } from "./draft";
import type { Batch, ShuffleConfig } from "./types";

export const MAX_CODES = 24;

export const DEFAULT_CONFIG: Omit<ShuffleConfig, "seed"> = {
  count: 4,
  startCode: 101,
  shuffleQuestions: true,
  shuffleOptions: true,
  keepFixed: true,
};

// Bỏ các ký tự dễ đọc nhầm (0/O, 1/I) vì giáo viên có thể phải gõ lại seed.
const SEED_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function randomSeed(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `TD-${[...bytes].map((b) => SEED_CHARS[b % SEED_CHARS.length]).join("")}`;
}

function withoutPins(snapshot: ExamSnapshot): ExamSnapshot {
  return {
    ...snapshot,
    questions: snapshot.questions.map((q) => ({
      ...q,
      options: q.options.map((o) => ({ ...o, isFixed: false })),
    })),
  };
}

export function createBatch(snapshot: ExamSnapshot, config: ShuffleConfig): Batch {
  const codes = Array.from({ length: config.count }, (_, i) => String(config.startCode + i));
  const { shuffleQuestions, shuffleOptions } = config;
  const variants = createVariants(
    config.keepFixed ? snapshot : withoutPins(snapshot),
    { shuffleQuestions, shuffleOptions },
    codes,
    config.seed,
  );
  return { snapshot, config, algoVersion: ALGO_VERSION, variants };
}

export interface PrintedQuestion {
  id: string;
  content: string;
  options: string[];
  // Có ở câu đầu tiên của nhóm dùng chung đoạn văn.
  passage: string | null;
}

// Nội dung của một mã đề theo đúng thứ tự in.
export function printedQuestions(batch: Batch, code: string): PrintedQuestion[] {
  const variant = batch.variants.find((v) => v.code === code);
  const byId = new Map(batch.snapshot.questions.map((q) => [q.id, q]));
  const layout = variant?.layout ?? [];
  const order = layout.map((l) => l.questionId);
  return layout.map(({ questionId, options }, i) => {
    const question = byId.get(questionId)!;
    const { groupId } = question;
    const opensGroup = groupId !== null && byId.get(order[i - 1] ?? "")?.groupId !== groupId;
    return {
      id: questionId,
      content: question.content,
      options: options.map((position) => question.options[position]!.content),
      passage: opensGroup ? printedPassage(batch.snapshot, groupId, order) : null,
    };
  });
}
