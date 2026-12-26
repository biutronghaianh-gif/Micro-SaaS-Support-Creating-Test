import type { Element } from "@xmldom/xmldom";
import { strFromU8, unzipSync } from "fflate";
import { type BankColumns, bankColumns, bankRow } from "./bank-table";
import { type Char, isVividColor, markedText } from "./marks";
import { createNumbering } from "./numbering";
import { attribute, child, children, elements, parseXml } from "./xml";
import type { FileText } from "./types";

export class DocxError extends Error {
  override name = "DocxError";
}

// Giới hạn sau khi giải nén, để file nén độc hại không làm đầy bộ nhớ.
const MAX_XML_BYTES = 30 * 1024 * 1024;

const PARTS = ["word/document.xml", "word/numbering.xml", "word/styles.xml"];

const IMAGE = "[hình]";
const FORMULA = "[công thức]";

const isOn = (element: Element | undefined) =>
  element !== undefined && !["0", "false", "off"].includes(attribute(element, "w:val") ?? "");

// Google Docs ghi màu tô bằng w:shd thay vì w:highlight.
function isHighlighted(run: Element | undefined): boolean {
  const highlight = attribute(child(run, "w:highlight"), "w:val");
  if (highlight !== null) {
    return !["none", "white", "black", "lightGray", "darkGray"].includes(highlight);
  }
  const fill = attribute(child(run, "w:shd"), "w:fill") ?? "";
  return isVividColor(fill);
}

function isUnderlined(run: Element | undefined): boolean {
  const value = attribute(child(run, "w:u"), "w:val");
  return value !== null && value !== "none";
}

function scriptOf(run: Element | undefined): Char["script"] {
  const value = attribute(child(run, "w:vertAlign"), "w:val");
  return value === "superscript" ? "sup" : value === "subscript" ? "sub" : null;
}

function readInline(parent: Element, out: Char[]): void {
  const push = (text: string, style: Omit<Char, "text"> = { marked: false }) => {
    for (const c of text) out.push({ ...style, text: c });
  };
  for (const node of elements(parent)) {
    switch (node.nodeName) {
      case "w:r": {
        const properties = child(node, "w:rPr");
        if (isOn(child(properties, "w:vanish"))) break;
        const marked = isHighlighted(properties);
        const underline = isUnderlined(properties);
        const style = { marked, underline, script: scriptOf(properties) };
        for (const part of elements(node)) {
          if (part.nodeName === "w:t") push(part.textContent ?? "", style);
          else if (part.nodeName === "w:tab") push(underline ? "   " : " ", { marked: false, underline });
          else if (part.nodeName === "w:br" || part.nodeName === "w:cr") push("\n");
          else if (part.nodeName === "w:noBreakHyphen") push("-", style);
          else if (/^(?:w:drawing|w:pict|mc:AlternateContent)$/.test(part.nodeName)) {
            out.push({ text: IMAGE, marked });
          } else if (part.nodeName === "w:object") out.push({ text: FORMULA, marked });
        }
        break;
      }
      case "m:oMath":
      case "m:oMathPara":
        out.push({ text: FORMULA, marked: false });
        break;
      case "w:hyperlink":
      case "w:ins":
      case "w:smartTag":
      case "w:fldSimple":
      case "w:sdt":
      case "w:sdtContent":
        readInline(node, out);
        break;
    }
  }
}

// Mỗi phần tử là một dòng.
function readParagraph(paragraph: Element, label: string): Char[][] {
  const chars: Char[] = [...label, ...(label ? " " : "")].map((text) => ({ text, marked: false }));
  readInline(paragraph, chars);
  const lines: Char[][] = [[]];
  for (const c of chars) {
    if (c.text === "\n") lines.push([]);
    else lines.at(-1)!.push(c);
  }
  return lines;
}

interface BodyReader {
  label: (properties: Element | undefined) => string;
  // Bảng ngân hàng câu hỏi gần nhất. Bảng sau cùng số cột, không có tiêu đề là phần nối tiếp.
  bank: BankColumns | null;
  lastNumber: number;
}

function readTable(table: Element, reader: BodyReader): Char[][] {
  const rows = children(table, "w:tr").map((row) =>
    children(row, "w:tc").map((cell) =>
      readBody(cell, reader).filter((line) => line.some((c) => c.text.trim() !== "")),
    ),
  );
  let inBank = rows[0]?.length === reader.bank?.count;
  return rows.flatMap((cells) => {
    const columns = bankColumns(cells);
    if (columns) {
      reader.bank = columns;
      inBank = true;
      return [];
    }
    const question =
      inBank && reader.bank ? bankRow(cells, reader.bank, reader.lastNumber + 1) : null;
    if (question) {
      reader.lastNumber = question.number;
      return question.lines;
    }
    // Hàng của bảng đáp án thành một dòng "1 B 11 C". Ô có nhiều dòng thì đọc lần lượt từng ô.
    if (cells.some((cell) => cell.length > 1)) return cells.flat();
    return [cells.flatMap((cell) => [...(cell[0] ?? []), { text: " ", marked: false }])];
  });
}

function readBody(parent: Element, reader: BodyReader): Char[][] {
  return elements(parent).flatMap((node): Char[][] => {
    if (node.nodeName === "w:p") return readParagraph(node, reader.label(child(node, "w:pPr")));
    if (node.nodeName === "w:tbl") return readTable(node, reader);
    if (["w:sdt", "w:sdtContent", "w:ins"].includes(node.nodeName)) return readBody(node, reader);
    return [];
  });
}

function unzip(bytes: Uint8Array): Record<string, Uint8Array> {
  // File .doc đời cũ bắt đầu bằng D0 CF 11 E0.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    throw new DocxError("Đây là file .doc cũ hoặc file có mật khẩu. Hãy mở bằng Word và lưu lại thành .docx.");
  }
  let size = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (file) => {
        if (!PARTS.includes(file.name)) return false;
        size += file.originalSize;
        if (size > MAX_XML_BYTES) throw new DocxError("File Word quá lớn.");
        return true;
      },
    });
  } catch (error) {
    if (error instanceof DocxError) throw error;
    throw new DocxError("Không mở được file. Hãy kiểm tra đây có phải file Word (.docx) không.");
  }
  if (!files["word/document.xml"]) throw new DocxError("Đây không phải file Word (.docx).");
  return files;
}

// Đọc file Word thành chữ để đưa vào parseExam. Dùng được cho cả đề lẫn file đáp án.
export function readDocx(bytes: Uint8Array): FileText {
  const files = unzip(bytes);
  const xml = (name: string) => {
    const file = files[name];
    try {
      return file && parseXml(strFromU8(file));
    } catch {
      throw new DocxError("File Word bị hỏng, không đọc được nội dung.");
    }
  };
  const body = child(xml("word/document.xml"), "w:body");
  if (!body) throw new DocxError("File Word bị hỏng, không đọc được nội dung.");

  const label = createNumbering(xml("word/numbering.xml"), xml("word/styles.xml"));
  const text = markedText(readBody(body, { label, bank: null, lastNumber: 0 })).join("\n");

  const warnings: string[] = [];
  const count = (placeholder: string) => text.split(placeholder).length - 1;
  if (count(IMAGE) > 0) {
    warnings.push(`File có ${count(IMAGE)} hình chưa đọc được, vị trí được ghi là ${IMAGE}`);
  }
  if (count(FORMULA) > 0) {
    warnings.push(`File có ${count(FORMULA)} công thức chưa đọc được, vị trí được ghi là ${FORMULA}`);
  }
  return { text, warnings };
}
