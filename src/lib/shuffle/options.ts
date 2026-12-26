import type { SnapshotOption } from "./types";

const LETTER = "(?<![\\p{L}\\p{N}])[A-H](?![\\p{L}\\p{N}])";
const MORE = `(?:\\s*(?:,|;|&|\\+|và|hoặc|lẫn|and|or)\\s*${LETTER})`;
const NAMED = "(?<!\\p{L})(?:cả|chỉ|đáp án|phương án|both|only|either|neither|option|answer)";
// Chữ cái phải viết hoa, còn các từ xung quanh thì viết kiểu nào cũng được.
const REFERENCE = new RegExp(`${NAMED}\\s+${LETTER}${MORE}*|${LETTER}${MORE}+`, "giu");
const LETTERS = new RegExp(LETTER, "gu");

// Các đáp án được nhắc bằng chữ cái, ví dụ "Cả A và B đều đúng" -> [0, 1].
export function referencedPositions(content: string): number[] {
  // Chữ dán từ PDF có thể để dấu tách rời, NFC gộp lại để so khớp được.
  const parts = content.normalize("NFC").match(REFERENCE) ?? [];
  const letters = parts.flatMap((part) => part.match(LETTERS) ?? []);
  return [...new Set(letters.map((l) => l.charCodeAt(0) - 65))];
}

// Các nhóm vị trí được phép đổi chỗ cho nhau.
// - Đáp án is_fixed đứng yên, và đáp án khác không nhảy qua nó. Nhờ vậy
//   "các đáp án trên" vẫn nói về đúng những đáp án ban đầu.
// - Đáp án nhắc tới A, B... thì chính nó và các đáp án được nhắc đều đứng yên.
export function movableSegments(options: readonly SnapshotOption[]): number[][] {
  const pinned = new Set<number>();
  options.forEach((option, i) => {
    const references = referencedPositions(option.content).filter((r) => r < options.length);
    if (references.length > 0) [i, ...references].forEach((p) => pinned.add(p));
  });

  const segments: number[][] = [[]];
  options.forEach((option, i) => {
    if (option.isFixed) segments.push([]);
    else if (!pinned.has(i)) segments.at(-1)!.push(i);
  });
  return segments.filter((s) => s.length > 1);
}
