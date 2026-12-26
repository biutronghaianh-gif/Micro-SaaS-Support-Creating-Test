import { type Char, isVividColor, starHighlighted } from "./marks";
import type { FileText } from "./types";

export class PdfError extends Error {
  override name = "PdfError";
}

const MAX_PAGES = 100;

type Matrix = readonly number[];
type Box = readonly [x1: number, y1: number, x2: number, y2: number];

interface Glyphs {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
}

interface TextLine {
  y: number;
  glyphs: Glyphs[];
}

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0]! * n[0]! + m[2]! * n[1]!,
  m[1]! * n[0]! + m[3]! * n[1]!,
  m[0]! * n[2]! + m[2]! * n[3]!,
  m[1]! * n[2]! + m[3]! * n[3]!,
  m[0]! * n[4]! + m[2]! * n[5]! + m[4]!,
  m[1]! * n[4]! + m[3]! * n[5]! + m[5]!,
];

function boxOf(points: readonly (readonly [number, number])[]): Box {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function transformBox(m: Matrix, [x1, y1, x2, y2]: Box): Box {
  const at = (x: number, y: number) =>
    [m[0]! * x + m[2]! * y + m[4]!, m[1]! * x + m[3]! * y + m[5]!] as const;
  return boxOf([at(x1, y1), at(x2, y1), at(x1, y2), at(x2, y2)]);
}

// Gom chữ thành dòng. Chữ trong một dòng có thể được vẽ lộn thứ tự nên phải xếp theo x,
// nhưng không được trộn hai cột của đề in hai cột: khi chữ nhảy ngược lên trên
// nhiều dòng thì đó là cột mới.
function toTextLines(glyphs: readonly Glyphs[]): TextLine[] {
  const done: TextLine[] = [];
  let column: TextLine[] = [];
  for (const g of glyphs) {
    const same = (line: TextLine | undefined) =>
      line !== undefined && Math.abs(line.y - g.y) < g.size * 0.45;
    const line = [column.at(-1), column.at(-2)].find(same);
    if (line) {
      line.glyphs.push(g);
      continue;
    }
    const last = column.at(-1);
    if (last && g.y > last.y) {
      done.push(...column);
      column = [];
    }
    column.push({ y: g.y, glyphs: [g] });
  }
  return [...done, ...column];
}

function toChars(line: TextLine, highlights: readonly Box[]): Char[] {
  const chars: Char[] = [];
  let end: number | null = null;
  for (const g of [...line.glyphs].sort((a, b) => a.x - b.x)) {
    // Khoảng trống giữa hai cụm chữ là dấu cách, kể cả khi PDF không lưu dấu cách.
    if (end !== null && g.x - end > g.size * 0.15) chars.push({ text: " ", marked: false });
    const letters = [...g.text];
    const y = g.y + g.size * 0.3;
    letters.forEach((text, i) => {
      const x = g.x + (g.width * (i + 0.5)) / letters.length;
      const marked = highlights.some(([x1, y1, x2, y2]) => x >= x1 && x <= x2 && y >= y1 && y <= y2);
      chars.push({ text, marked });
    });
    end = Math.max(end ?? -Infinity, g.x + g.width);
  }
  return chars;
}

const loadPdfjs = () => import("pdfjs-dist/legacy/build/pdf.mjs");
type Pdfjs = Awaited<ReturnType<typeof loadPdfjs>>;
type Page = Awaited<
  ReturnType<Awaited<ReturnType<Pdfjs["getDocument"]>["promise"]>["getPage"]>
>;

// Word xuất phần tô màu thành hình chữ nhật có màu nằm dưới chữ.
async function drawnHighlights(pdfjs: Pdfjs, page: Page) {
  const { OPS } = pdfjs;
  const { fnArray, argsArray } = await page.getOperatorList();
  const fills = new Set<number>([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke]);
  const images = new Set<number>([OPS.paintImageXObject, OPS.paintInlineImageXObject]);
  const boxes: Box[] = [];
  let hasImage = false;
  let state: { matrix: Matrix; color: string } = { matrix: [1, 0, 0, 1, 0, 0], color: "" };
  const stack: (typeof state)[] = [];

  fnArray.forEach((fn, i) => {
    const args = argsArray[i];
    if (images.has(fn)) hasImage = true;
    else if (fn === OPS.save) stack.push(state);
    else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) state = stack.pop() ?? state;
    else if (fn === OPS.transform) state = { ...state, matrix: multiply(state.matrix, args) };
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(state);
      if (args?.[0]) state = { ...state, matrix: multiply(state.matrix, args[0]) };
    } else if (fn === OPS.setFillRGBColor) {
      state = { ...state, color: String(args[0]).replace("#", "") };
    } else if (fn === OPS.setFillColorN) state = { ...state, color: "" };
    else if (fn === OPS.constructPath && fills.has(args[0]) && args[2] && isVividColor(state.color)) {
      const [x1, y1, x2, y2] = args[2] as ArrayLike<number> & Iterable<number>;
      boxes.push(transformBox(state.matrix, [x1!, y1!, x2!, y2!]));
    }
  });
  return { boxes, hasImage };
}

// Tô bằng công cụ highlight của trình đọc PDF được lưu thành ghi chú riêng.
async function annotatedHighlights(page: Page): Promise<Box[]> {
  const annotations = await page.getAnnotations();
  return annotations
    .filter((a) => a.subtype === "Highlight")
    .flatMap((a): Box[] => {
      const quads: number[] = [...(a.quadPoints ?? [])];
      if (quads.length < 8) return [boxOf([[a.rect[0], a.rect[1]], [a.rect[2], a.rect[3]]])];
      const boxes: Box[] = [];
      for (let i = 0; i + 8 <= quads.length; i += 8) {
        const q = quads.slice(i, i + 8);
        boxes.push(boxOf([0, 2, 4, 6].map((k) => [q[k]!, q[k + 1]!] as const)));
      }
      return boxes;
    });
}

async function readPage(pdfjs: Pdfjs, page: Page) {
  const [content, drawn, annotated] = await Promise.all([
    page.getTextContent(),
    drawnHighlights(pdfjs, page),
    annotatedHighlights(page),
  ]);
  const glyphs = content.items.flatMap((item): Glyphs[] => {
    if (!("str" in item)) return [];
    const text = item.str.replace(/\p{Cc}/gu, "");
    if (text.trim() === "") return [];
    const [a, b, , , x, y] = item.transform as number[];
    return [{ text, x: x!, y: y!, width: item.width, size: Math.hypot(a!, b!) || item.height }];
  });
  const highlights = [...drawn.boxes, ...annotated];
  return {
    lines: toTextLines(glyphs).map((line) => toChars(line, highlights)),
    hasImage: drawn.hasImage,
  };
}

// Đọc file PDF có chữ để đưa vào parseExam. Dùng được cho cả đề lẫn file đáp án.
export async function readPdf(bytes: Uint8Array): Promise<FileText> {
  const pdfjs = await loadPdfjs();
  // pdf.js giữ luôn vùng nhớ được truyền vào, nên đưa cho nó một bản sao.
  const task = pdfjs.getDocument({ data: bytes.slice(), verbosity: pdfjs.VerbosityLevel.ERRORS });
  try {
    const doc = await task.promise.catch((error: unknown) => {
      if (error instanceof Error && error.name === "PasswordException") {
        throw new PdfError("File PDF có mật khẩu. Hãy bỏ mật khẩu rồi tải lại.");
      }
      throw new PdfError("Không mở được file. Hãy kiểm tra đây có phải file PDF không.");
    });
    if (doc.numPages > MAX_PAGES) throw new PdfError(`File PDF dài quá ${MAX_PAGES} trang.`);

    const lines: Char[][] = [];
    const emptyPages: number[] = [];
    let hasImage = false;
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await readPage(pdfjs, await doc.getPage(n));
      if (page.lines.length === 0) emptyPages.push(n);
      else hasImage ||= page.hasImage;
      lines.push(...page.lines);
    }
    if (lines.length === 0) {
      throw new PdfError("File PDF không có chữ, có thể là bản scan hoặc ảnh chụp nên chưa đọc được.");
    }

    const warnings: string[] = [];
    if (emptyPages.length > 0) {
      warnings.push(`Trang ${emptyPages.join(", ")} không có chữ, có thể là ảnh scan nên chưa đọc được`);
    }
    if (hasImage) warnings.push("File có hình chưa đọc được, kiểm tra lại các câu dùng hình");
    return { text: starHighlighted(lines).join("\n"), warnings };
  } finally {
    await task.destroy();
  }
}
