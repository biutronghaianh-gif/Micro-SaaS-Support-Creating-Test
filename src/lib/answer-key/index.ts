import type { CodedVariant } from "@/lib/shuffle";

// Hàng đầu là mã đề, mỗi hàng sau là một câu.
export function answerMatrix(variants: readonly CodedVariant[]): string[][] {
  const count = variants[0]?.layout.length ?? 0;
  return [
    ["Câu", ...variants.map((v) => v.code)],
    ...Array.from({ length: count }, (_, i) => [
      `${i + 1}`,
      ...variants.map((v) => v.answerKey[i + 1] ?? ""),
    ]),
  ];
}

// BOM để Excel nhận đúng tiếng Việt.
export const toCsv = (rows: readonly string[][]) =>
  `\uFEFF${rows.map((row) => row.join(",")).join("\r\n")}`;

// Ngăn cách bằng tab thì dán thẳng vào Excel hay Word thành bảng.
export const toTsv = (rows: readonly string[][]) => rows.map((row) => row.join("\t")).join("\n");
