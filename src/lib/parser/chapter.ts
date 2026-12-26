import { plainText } from "@/lib/rich-text";

interface Chapter {
  // "Chương 2", hoặc cả tên nếu chương không có số.
  id: string;
  name: string;
}

const NUMBERED = /^(chương|chapter|chủ đề|chuyên đề)\s+(\d{1,2}|[IVX]+)(?![\p{L}\p{N}])\s*(?:[.:)–—-]\s*)?(.*)$/iu;

function readChapter(text: string): Chapter {
  if (/^\d{1,2}$/.test(text)) return { id: `Chương ${Number(text)}`, name: "" };
  const match = NUMBERED.exec(text);
  if (!match) return { id: text, name: "" };
  const kind = match[1]!.charAt(0).toUpperCase() + match[1]!.slice(1).toLowerCase();
  const number = /^\d/.test(match[2]!) ? String(Number(match[2])) : match[2]!.toUpperCase();
  return { id: `${kind} ${number}`, name: match[3]!.trim() };
}

// Đề mục "Chương 2: Phần cứng". Không có dấu ngăn cách thì tên phải viết hoa,
// để "Chương 2 nói về..." không bị coi là đề mục.
export function chapterHeading(input: string): string | null {
  const text = plainText(input);
  const match = NUMBERED.exec(text);
  if (!match) return null;
  const separated = match[3] === "" || /[.:)–—-]\s*$/u.test(text.slice(0, text.length - match[3]!.length));
  return separated || /^\p{Lu}/u.test(match[3]!) ? text : null;
}

// Dòng "Chương: ..." nằm trong một câu.
export const chapterLine = (text: string): string | null =>
  /^chương\s*:\s*(.+)$/iu.exec(plainText(text))?.[1] ?? null;

// Mã câu kiểu "C2-1-003": câu của chương 2.
export const chapterFromCode = (code: string): string | null =>
  /^(?:c|ch|chương)\s*(\d{1,2})[-._ ]/iu.exec(code)?.[1] ?? null;

// Chú thích ở đầu ngân hàng: "C1: Tổng quan; C2: Phần cứng".
const LEGEND = /(?<![\p{L}\p{N}])C(\d{1,2})\s*:\s*([^;.]+)/gu;

// Ghép tên vào số chương, vì tên thường chỉ được ghi một lần.
export function chapterLabels(raw: readonly (string | null)[], headings: readonly string[], preamble: readonly string[]) {
  const names = new Map<string, string>();
  const add = ({ id, name }: Chapter) => {
    if (name !== "" && !names.has(id)) names.set(id, name);
  };
  for (const text of [...headings, ...raw]) if (text !== null) add(readChapter(text));
  for (const line of preamble) {
    for (const [, number, name] of plainText(line).matchAll(LEGEND)) {
      add({ id: `Chương ${Number(number)}`, name: name!.trim() });
    }
  }
  return raw.map((text) => {
    if (text === null) return null;
    const { id } = readChapter(text);
    const name = names.get(id);
    return name ? `${id}: ${name}` : id;
  });
}
