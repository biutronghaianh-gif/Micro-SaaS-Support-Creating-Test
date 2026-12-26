import { createRandom, shuffled } from "@/lib/shuffle/random";

// Rút câu ngẫu nhiên từ ngân hàng theo chương và mức độ. Không dùng AI.
// Tăng lên mỗi khi cùng ngân hàng, cùng bảng số câu và cùng seed cho ra các câu khác.
export const PICK_VERSION = 1;

const MAX_ATTEMPTS = 500;

export class PickError extends Error {
  override name = "PickError";
}

export interface BankQuestion {
  id: string;
  groupId: string | null;
  chapter: string | null;
  difficulty: string | null;
}

// Số câu cần rút ở một ô của bảng chương x mức độ.
export interface PlanCell {
  chapter: string | null;
  difficulty: string | null;
  count: number;
}

export type CellKey = Pick<PlanCell, "chapter" | "difficulty">;

export const chapterOf = (q: Pick<BankQuestion, "chapter">): string | null => q.chapter?.trim() || null;

export const cellKey = ({ chapter, difficulty }: CellKey) => JSON.stringify([chapter, difficulty]);

const keyOf = (q: BankQuestion) => cellKey({ chapter: chapterOf(q), difficulty: q.difficulty });

// Các chương theo thứ tự xuất hiện, câu chưa có chương đứng cuối.
export function chaptersOf(questions: readonly Pick<BankQuestion, "chapter">[]): (string | null)[] {
  const all = [...new Set(questions.map(chapterOf))];
  return [...all.filter((c) => c !== null), ...(all.includes(null) ? [null] : [])];
}

export function countCells(questions: readonly BankQuestion[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const q of questions) counts.set(keyOf(q), (counts.get(keyOf(q)) ?? 0) + 1);
  return counts;
}

export interface SpreadRow {
  available: number;
  // Số câu của chương ở các mức độ khác, để phần lẻ không dồn hết vào chương đầu.
  others: number;
}

// Chia đều total câu cho các chương. Chương thiếu câu thì phần còn lại dồn sang chương khác.
export function spread(total: number, rows: readonly SpreadRow[]): number[] {
  const counts = rows.map(() => 0);
  for (let left = total; left > 0; left--) {
    let best = -1;
    rows.forEach((row, i) => {
      if (counts[i]! >= row.available) return;
      const current = best < 0 ? Infinity : counts[best]!;
      if (counts[i]! < current || (counts[i] === current && row.others < rows[best]!.others)) best = i;
    });
    if (best < 0) break;
    counts[best]!++;
  }
  return counts;
}

// Trả về id các câu được rút, theo thứ tự trong ngân hàng.
export function pickQuestions(
  questions: readonly BankQuestion[],
  plan: readonly PlanCell[],
  seed: string,
): string[] {
  const available = countCells(questions);
  const needed = new Map<string, number>();
  for (const cell of plan) {
    if (cell.count <= 0) continue;
    const key = cellKey(cell);
    const count = (needed.get(key) ?? 0) + cell.count;
    if (count > (available.get(key) ?? 0)) {
      throw new PickError("Ngân hàng không còn đủ câu cho bảng này. Hãy giảm số câu ở ô bị thiếu.");
    }
    needed.set(key, count);
  }
  if (needed.size === 0) throw new PickError("Hãy nhập số câu cần rút.");

  // Câu chung đoạn văn phải được rút cả nhóm, nếu không bài điền từ sẽ thiếu chỗ trống.
  const units = new Map<string, BankQuestion[]>();
  for (const q of questions) {
    const key = q.groupId === null ? `question:${q.id}` : `group:${q.groupId}`;
    units.set(key, [...(units.get(key) ?? []), q]);
  }

  const random = createRandom(`${seed}|pick`);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const left = new Map(needed);
    const picked = new Set<string>();
    for (const unit of shuffled([...units.values()], random)) {
      const cells = countCells(unit);
      if ([...cells].some(([key, count]) => count > (left.get(key) ?? 0))) continue;
      for (const [key, count] of cells) left.set(key, left.get(key)! - count);
      for (const q of unit) picked.add(q.id);
    }
    if ([...left.values()].every((count) => count === 0)) {
      return questions.filter((q) => picked.has(q.id)).map((q) => q.id);
    }
  }
  throw new PickError(
    "Không ghép được đúng số câu này, vì các câu chung một đoạn văn phải được rút cùng nhau. Hãy tăng hoặc giảm vài câu.",
  );
}
