import { IMAGE_TEXT, plainText } from "@/lib/rich-text";
import { chapterHeading } from "./chapter";
import type { ParsedQuestion } from "./types";

export interface Line {
  number: number;
  text: string;
  afterBlank: boolean;
}

// Dòng đánh số trang khi chép từ PDF.
const PAGE_NUMBER =
  /^(?:(?:trang|page)\s*\d+(?:\s*(?:\/|of)\s*\d+.*)?|mã đề.{0,40}(?:trang|page)\s*\d+\s*\/\s*\d+)$/iu;

export function toLines(input: string): Line[] {
  const lines: Line[] = [];
  let afterBlank = false;
  // Chữ dán từ PDF có thể để dấu tách rời, NFC gộp lại để so khớp được.
  const rows = input
    .normalize("NFC")
    .replace(/[\u200B-\u200D\u2060\uFEFF\u00AD]/g, "")
    .split(/\r\n|[\n\r\v\f\u2028\u2029]/);
  rows.forEach((row, i) => {
    const text = row.replace(/\s+/g, " ").trim();
    if (text === "") afterBlank = true;
    else if (!PAGE_NUMBER.test(text)) {
      lines.push({ number: i + 1, text, afterBlank });
      afterBlank = false;
    }
  });
  return lines;
}

// Dòng bị ngắt giữa câu thì nối lại, còn dòng bắt đầu ý mới thì giữ xuống dòng.
export function joinLines(texts: readonly string[]): string {
  return texts
    .filter((t) => t !== "")
    .reduce((all, t) => (all === "" ? t : all + (/^(?![a-h][.)])[\p{Ll},;.?!)]/u.test(plainText(t)) ? " " : "\n") + t), "");
}

const LABELLED = /^(?:câu|question)\s*(\d{1,3})\s*((?:\([^)]*\)|\[(?!u\]|su[bp]\]|math\]|hình[:\]])[^\]]*\])(?=\s*\S|$))?\s*([.:)]|$)?\s*(.*)$/iu;
const BARE = /^(\d{1,3})[.)](?!\d)\s*(.+)$/u;

export interface QuestionStart {
  number: number;
  content: string;
  labelled: boolean;
}

export function questionStart(text: string): QuestionStart | null {
  const labelled = LABELLED.exec(text);
  // Phải có dấu ngăn cách, để "Câu 3 và câu 4 đều..." không thành câu mới.
  if (labelled && (labelled[2] !== undefined || labelled[3] !== undefined)) {
    const content = [labelled[2], labelled[4]].filter(Boolean).join(" ");
    return { number: Number(labelled[1]), content, labelled: true };
  }
  const bare = BARE.exec(text);
  return bare ? { number: Number(bare[1]), content: bare[2]!, labelled: false } : null;
}

const LEVELS: Record<string, ParsedQuestion["difficulty"]> = {
  NB: "nhan_biet",
  TH: "thong_hieu",
  VD: "van_dung",
  VDC: "van_dung_cao",
};

// Bỏ nhãn "(NB)", "[VDC]", "(0,25 điểm)" ở đầu câu. Ngoặc khác là nội dung nên giữ lại.
export function takeTags(text: string): Pick<ParsedQuestion, "content" | "difficulty"> {
  let level: ParsedQuestion["difficulty"] = null;
  let content = text;
  for (;;) {
    const tag = /^[([]\s*(?:(NB|TH|VDC|VD)|\d+(?:[.,]\d+)?\s*(?:điểm|đ|points?|pts?))\s*[)\]]\s*[.:]?\s*/iu.exec(content);
    if (!tag) return { content, difficulty: level };
    if (tag[1]) level = LEVELS[tag[1].toUpperCase()]!;
    content = content.slice(tag[0].length);
  }
}

// Dòng chỉ có hình.
export const isImageLine = (text: string) => text !== "" && plainText(text).replaceAll(IMAGE_TEXT, "").trim() === "";

export interface OptionPart {
  label: string;
  starred: boolean;
  text: string;
  // Vị trí của dấu * hoặc chữ cái, và của nội dung, trong dòng đầu vào.
  start: number;
  contentStart: number;
}

const OPTION = /^(\*?)\s*([A-H])\s*([.):])\s*(.*)$/u;

export const optionLabel = (text: string): string | null => OPTION.exec(text)?.[2] ?? null;

const nextLetter = (letter: string) => String.fromCharCode(letter.charCodeAt(0) + 1);

function findInline(text: string, letter: string, separator: string) {
  // "D." ở cuối dòng là đáp án có nội dung bị ngắt xuống dòng sau. Từ E trở đi thì không
  // nhận, để "D. Vitamin E." không bị tách.
  const next = letter <= "D" ? "(?=\\S|$)" : "(?=\\S)";
  const match = new RegExp(`\\s(\\*?)\\s?${letter}\\s?[${separator}]\\s?${next}`, "u").exec(text);
  return match && { at: match.index, end: match.index + match[0].length, starred: match[1] === "*" };
}

// Tách "A. go B. goes" thành từng đáp án. Chỉ tách ở chữ cái kế tiếp, và không tách
// nếu chữ cái đó đứng đầu một dòng sau ("A. Viêm gan B. ..." rồi mới tới dòng "B. ...").
export function splitOptions(text: string, laterLabels: ReadonlySet<string>): OptionPart[] {
  const first = OPTION.exec(text);
  if (!first) return [];
  const contentStart = text.length - first[4]!.length;
  const parts: OptionPart[] = [
    { label: first[2]!, starred: first[1] === "*", text: first[4]!, start: 0, contentStart },
  ];
  for (;;) {
    const last = parts.at(-1)!;
    const label = nextLetter(last.label);
    if (label > "H" || laterLabels.has(label)) return parts;
    const found = findInline(` ${last.text}`, label, first[3]!);
    if (!found) return parts;
    const rest = ` ${last.text}`.slice(found.end);
    last.text = ` ${last.text}`.slice(0, found.at).trim();
    // found tính trên chuỗi có thêm một dấu cách ở đầu, nên end phải trừ 1.
    const start = last.contentStart + found.at;
    const contentStart = last.contentStart + found.end - 1;
    parts.push({ label, starred: found.starred, text: rest, start, contentStart });
  }
}

// Vị trí "A." nằm giữa dòng câu hỏi, ví dụ "Câu 1: She ___. A. go B. goes".
// Phải có cả "B." phía sau, để "vitamin A. ..." không bị coi là đáp án.
export function inlineOptionsAt(text: string): number | null {
  for (const separator of [".", ")", ":"]) {
    const a = findInline(` ${text}`, "A", separator);
    if (a && findInline(` ${text}`.slice(a.end - 1), "B", separator)) return a.at;
  }
  return null;
}

export function explanationStart(text: string): string | null {
  const match =
    /^(?:lời giải(?: chi tiết)?|giải thích|hướng dẫn giải|explanation)\s*(?::|$)\s*(.*)$/iu.exec(text);
  return match ? match[1]! : null;
}

export interface AnswerLine {
  letters: string[];
  rest: string;
}

// "Đáp án: B", "Đáp án đúng là B", "Đáp án: B. goes". Dòng để trống trả về letters rỗng.
export function answerLine(text: string): AnswerLine | null {
  const head = /^(?:đáp án|đ\/?a|answer|key)(?:\s+đúng)?(?:\s+là)?(\s*:\s*|\s+|$)(.*)$/iu.exec(text);
  if (!head) return null;
  const hasColon = head[1]!.includes(":");
  const body = head[2]!;
  if (/^[.…_\s]*$/u.test(body)) return { letters: [], rest: "" };
  const letters = /^([A-H](?:\s*(?:,|và|and|&)\s*[A-H])*)(?![\p{L}\p{N}])\s*[.):,-]?\s*(.*)$/iu.exec(body);
  // Không có dấu hai chấm thì cả dòng chỉ được là chữ cái: "Đáp án A sai vì..." là lời văn.
  if (!letters || (!hasColon && letters[2] !== "")) return null;
  return {
    letters: letters[1]!.split(/[^A-Ha-h]+/u).filter(Boolean).map((l) => l.toUpperCase()),
    rest: letters[2]!,
  };
}

export interface FixedLine {
  letters: string[];
  wholeQuestion: boolean;
}

// "Cố định: D" giữ yên đáp án D, "Cố định: x" hoặc "Cố định: có" giữ yên cả câu.
export function fixedLine(text: string): FixedLine | null {
  const value = /^cố định\s*:\s*(.+)$/iu.exec(text)?.[1];
  if (value === undefined) return null;
  if (/^(?:x|có|yes|true|1|✓|✔|tất cả|cả câu)$/iu.test(value)) {
    return { letters: [], wholeQuestion: true };
  }
  if (/^(?:không|no|false|0|-)$/iu.test(value)) return { letters: [], wholeQuestion: false };
  if (!/^[A-H](?:\s*(?:,|;|và)?\s*[A-H])*$/iu.test(value)) return null;
  return { letters: value.toUpperCase().match(/[A-H]/g) ?? [], wholeQuestion: false };
}

const TABLE_HEADING = /^(?:bảng\s+)?(?:đáp án|answer key|answers|key)(?:\s+đề)?\s*:?\s*/iu;
const PAIR = "(?:câu ?)?(\\d{1,3}) ?[.:)–-]? ?([A-H])(?![\\p{L}\\p{N}])[ ,;|.]*";
const TABLE_ROW = new RegExp(`^(?:${PAIR})+$`, "iu");

// Một hàng của bảng "1.B 2.A 3.D".
export const isAnswerRow = (text: string) => TABLE_ROW.test(text.replace(TABLE_HEADING, ""));

export interface AnswerTable {
  entries: { number: number; letter: string }[];
  rest: Line[];
}

const GRID_NUMBERS = /^(?:câu(?: số| hỏi)? ?:? ?)?(\d{1,3}(?: \d{1,3})+)$/iu;
const GRID_LETTERS = /^(?:(?:[Đđ]áp án|ĐÁP ÁN|[Đđ]\/?[Aa]) ?:? ?)?([A-H](?: [A-H])+)$/u;

// Bảng lưới: một hàng số câu, ngay dưới là một hàng chữ cái. Hai hàng lệch số ô thì bỏ qua,
// vì có ô trống là không biết chữ cái nào thuộc câu nào.
function gridEntries(numbers: string, letters: string): AnswerTable["entries"] {
  const n = GRID_NUMBERS.exec(numbers)?.[1]!.split(" ") ?? [];
  const l = GRID_LETTERS.exec(letters)?.[1]!.split(" ") ?? [];
  return n.length === l.length ? n.map((x, i) => ({ number: Number(x), letter: l[i]! })) : [];
}

// Lấy bảng "1.B 2.A 3.D" ra khỏi đề. Dòng chỉ có một cặp, như "1. B", chỉ được tính
// khi nằm dưới tiêu đề "Đáp án" hoặc cạnh một dòng khác của bảng, trừ khi cả văn bản là đáp án.
export function takeAnswerTable(lines: readonly Line[], onlyAnswers = false): AnswerTable {
  const heading = lines.map((l) => TABLE_HEADING.exec(l.text)?.[0] ?? "");
  const rows = lines.map((l, i) => {
    const text = l.text.slice(heading[i]!.length);
    if (!TABLE_ROW.test(text)) return [];
    return [...text.matchAll(new RegExp(PAIR, "giu"))].map(([, number, letter]) => ({
      number: Number(number),
      letter: letter!.toUpperCase(),
    }));
  });
  const inGrid = new Set<number>();
  for (let i = 0; i + 1 < lines.length; i++) {
    const grid = gridEntries(lines[i]!.text, lines[i + 1]!.text);
    if (grid.length === 0) continue;
    rows[i] = grid;
    rows[i + 1] = [];
    inGrid.add(i).add(i + 1);
  }
  const isHeadingOnly = (i: number) => heading[i] !== "" && heading[i]!.trim() === lines[i]?.text;
  const isRow = (i: number) =>
    inGrid.has(i) ||
    rows[i]!.length > 1 ||
    (rows[i]!.length === 1 &&
      (onlyAnswers || (rows[i - 1]?.length ?? 0) > 0 || (rows[i + 1]?.length ?? 0) > 0 || isHeadingOnly(i - 1)));

  const entries: AnswerTable["entries"] = [];
  const rest: Line[] = [];
  lines.forEach((line, i) => {
    if (isRow(i)) {
      entries.push(...rows[i]!);
      // "Câu 1: B" trong file đáp án có thể mở đầu một lời giải ở các dòng dưới.
      if (onlyAnswers && rows[i]!.length === 1 && questionStart(line.text)) rest.push(line);
    } else if (!(isHeadingOnly(i) && i + 1 < lines.length && isRow(i + 1))) rest.push(line);
  });
  return { entries, rest };
}

// "1 A B C D": mỗi cột là đáp án của một mã đề.
export const isManyCodesRow = (text: string) => /^(?:câu ?)?\d{1,3}(?: [A-H]){2,}$/iu.test(text);

// Câu trong file đáp án: "B", "B. goes", "Chọn B". Trả về null nếu là lời văn.
export function answerOnly(text: string): AnswerLine | null {
  const match =
    /^(?:=> ?)?(?:chọn (?:đáp án |phương án |câu )?)?([A-H])(?:$|\s*[.):,–-]\s*(.*)$)/iu.exec(text);
  return match && { letters: [match[1]!.toUpperCase()], rest: match[2] ?? "" };
}

const HEADING =
  /^(?:(?:phần|part|section)\s+(?:[IVX]+|\d+|[A-Z])(?![\p{L}\p{N}])|[-–—=_*. ]*(?:hết|the end)[-–—=_*. ]*$|[-–—=_*. ]+$)/iu;
const SHARED_INTRO = /^(?:read the (?:following|passage|text)|mark the letter|đọc (?:đoạn|văn bản|bài))/iu;

// "II. ĐỌC HIỂU". Chữ số La Mã phải viết hoa.
const ROMAN_HEADING = /^[IVX]+\s?[.):–-]\s*\p{Lu}/u;

export const isEnd = (text: string) => /^[-–—=_*. ]*(?:hết|the end)[-–—=_*. ]*$/iu.test(text);
export const isHeading = (text: string) => HEADING.test(text) || ROMAN_HEADING.test(text) || chapterHeading(text) !== null;
export const isSharedIntro = (text: string) => SHARED_INTRO.test(text);
export const startsNewSection = (text: string) => isHeading(text) || SHARED_INTRO.test(text);
