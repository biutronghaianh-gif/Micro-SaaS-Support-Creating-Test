import { chapterFromCode } from "./chapter";
import type { Char } from "./marks";

// Ngân hàng câu hỏi thường là một bảng Word, mỗi hàng một câu:
//   STT | Mã | Nội dung | Đáp án | Loại câu | Cố định
// hoặc có cột riêng cho từng đáp án A, B, C, D. Phần này đổi mỗi hàng về mẫu gõ tay
// ("Câu 1 (NB): ...", "A. ...", "Đáp án: B") để parseExam đọc như mọi đề khác.

type Role = "number" | "content" | "answer" | "level" | "fixed" | "explanation" | "chapter" | "code" | `option ${string}`;

export type Cell = Char[][];

export interface BankColumns {
  count: number;
  roles: ReadonlyMap<Role, number>;
}

const HEADERS: [Role, RegExp][] = [
  ["number", /^(?:stt|tt|câu|câu số|số câu|số tt)$/],
  ["content", /^(?:nội dung(?: câu hỏi)?|câu hỏi|đề bài)$/],
  ["answer", /^(?:đáp án|đáp án đúng|đ\/?a|answer|key)$/],
  ["level", /^(?:loại câu|loại|mức độ|độ khó|cấp độ)$/],
  ["fixed", /^cố định$/],
  ["chapter", /^(?:chương|chương số|tên chương|chủ đề)$/],
  ["code", /^(?:mã|mã câu(?: hỏi)?|id)$/],
  ["explanation", /^(?:lời giải|giải thích|hướng dẫn giải)$/],
];

const LEVELS: [string, RegExp][] = [
  ["NB", /^(?:dễ|nhận biết|nb|1)$/],
  ["TH", /^(?:tb|trung bình|thông hiểu|th|2)$/],
  ["VD", /^(?:khó|vận dụng|vd|3)$/],
  ["VDC", /^(?:rất khó|vận dụng cao|vdc|4)$/],
];

const plain = (cell: Cell | undefined): string =>
  (cell ?? [])
    .map((line) => line.map((c) => c.text).join(""))
    .join(" ")
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();

const typed = (text: string): Char[] => [...text].map((c) => ({ text: c, marked: false }));

function roleOf(header: string): Role | null {
  const text = header.toLowerCase().replace(/[:.]$/, "").trim();
  const option = /^(?:(?:đáp án|phương án|lựa chọn) )?([a-h])$/.exec(text);
  if (option) return `option ${option[1]!.toUpperCase()}`;
  return HEADERS.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

export function bankColumns(header: readonly Cell[]): BankColumns | null {
  const roles = new Map<Role, number>();
  header.forEach((cell, i) => {
    const role = roleOf(plain(cell));
    if (role !== null && !roles.has(role)) roles.set(role, i);
  });
  const isBank = roles.has("content") && (roles.has("answer") || roles.has("option B"));
  return isBank ? { count: header.length, roles } : null;
}

// Bỏ nhãn đã gõ sẵn trong ô, ví dụ "Câu 1:" hoặc "A.", để không bị lặp nhãn.
function withoutLabel(line: readonly Char[], label: RegExp): Char[] {
  const match = label.exec(line.map((c) => c.text).join("").normalize("NFC"));
  return match ? line.slice(match[0].length) : [...line];
}

// Trả về null khi hàng không phải một câu hỏi, ví dụ hàng "Chương 2" gộp ô.
export function bankRow(
  cells: readonly Cell[],
  { count, roles }: BankColumns,
  fallbackNumber: number,
): { number: number; lines: Char[][] } | null {
  const cell = (role: Role) => (roles.has(role) ? cells[roles.get(role)!] : undefined);
  const [first, ...rest] = cell("content") ?? [];
  if (cells.length !== count || !first) return null;

  const number = Number(/^\D*(\d{1,3})\D*$/.exec(plain(cell("number")))?.[1] ?? fallbackNumber);
  const levelText = plain(cell("level")).toLowerCase();
  const level = LEVELS.find(([, pattern]) => pattern.test(levelText))?.[0];
  const lines: Char[][] = [
    [
      ...typed(`Câu ${number}${level ? ` (${level})` : ""}: `),
      ...withoutLabel(first, /^\s*câu\s*\d+\s*[.:)]\s*/iu),
    ],
    ...rest,
  ];

  for (const letter of "ABCDEFGH") {
    const option = cell(`option ${letter}`);
    if (!option || option.length === 0) continue;
    const label = new RegExp(`^\\s*${letter}\\s*[.:)]\\s*`, "u");
    lines.push([...typed(`${letter}. `), ...withoutLabel(option[0]!, label)], ...option.slice(1));
  }

  const answer = plain(cell("answer"));
  if (answer !== "") lines.push(typed(`Đáp án: ${answer}`));
  const fixed = plain(cell("fixed"));
  if (fixed !== "") lines.push(typed(`Cố định: ${fixed}`));
  const chapter = plain(cell("chapter")) || chapterFromCode(plain(cell("code")));
  if (chapter) lines.push(typed(`Chương: ${chapter}`));
  const [reason, ...more] = cell("explanation") ?? [];
  if (reason) lines.push([...typed("Lời giải: "), ...reason], ...more);
  return { number, lines };
}
