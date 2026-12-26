import type { Element } from "@xmldom/xmldom";
import { strFromU8, unzipSync } from "fflate";
import { FORMULA_TEXT, IMAGE_TEXT } from "@/lib/rich-text";
import { type BankColumns, bankColumns, bankRow } from "./bank-table";
import { MediaReader, type MediaTag } from "./docx-media";
import { optionLabel, questionStart } from "./lines";
import { type Char, isVividColor, markedText } from "./marks";
import { createNumbering } from "./numbering";
import { attribute, child, children, elements, parseXml } from "./xml";
import type { FileText } from "./types";

export class DocxError extends Error {
  override name = "DocxError";
}

// Giới hạn sau khi giải nén, để file nén độc hại không làm đầy bộ nhớ.
const MAX_XML_BYTES = 30 * 1024 * 1024;
const MAX_MEDIA_BYTES = 300 * 1024 * 1024;

const RELATIONSHIPS = "word/_rels/document.xml.rels";
const PARTS = ["word/document.xml", "word/numbering.xml", "word/styles.xml", RELATIONSHIPS];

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

const isHighlightedEquation = (element: Element): boolean =>
  elements(element).some((e) => (e.nodeName === "w:rPr" ? isHighlighted(e) : isHighlightedEquation(e)));

// Hình đặt tự do được gom vào floating để đặt chỗ sau khi đọc xong cả đoạn.
function readInline(parent: Element, out: Char[], floating: Char[], media: MediaReader): void {
  const push = (text: string, style: Omit<Char, "text"> = { marked: false }) => {
    for (const c of text) out.push({ ...style, text: c });
  };
  const pushMedia = (tag: MediaTag, marked: boolean) => {
    if (tag.text !== "") (tag.floating ? floating : out).push({ text: tag.text, marked, object: true });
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
          else if (part.nodeName === "w:drawing") pushMedia(media.drawing(part), marked);
          else if (part.nodeName === "w:pict") pushMedia(media.legacy(part), marked);
          else if (part.nodeName === "w:object") pushMedia(media.object(part), marked);
          else if (part.nodeName === "mc:AlternateContent") pushMedia(media.alternate(part), marked);
        }
        break;
      }
      case "m:oMath":
      case "m:oMathPara":
        pushMedia(media.equation(node), isHighlightedEquation(node));
        break;
      case "w:hyperlink":
      case "w:ins":
      case "w:smartTag":
      case "w:fldSimple":
      case "w:sdt":
      case "w:sdtContent":
        readInline(node, out, floating, media);
        break;
    }
  }
}

const lineText = (line: readonly Char[]) => line.map((c) => c.text).join("").normalize("NFC").replace(/\s+/g, " ").trim();

// Hình đứng ngay trước "Câu 1:" hoặc "A." thì đưa ra cuối dòng, để nhãn vẫn ở đầu dòng.
function labelFirst(line: Char[]): Char[] {
  const at = line.findIndex((c) => !c.object && c.text.trim() !== "");
  if (at <= 0 || !line.slice(0, at).some((c) => c.object)) return line;
  const rest = line.slice(at);
  const text = lineText(rest);
  return questionStart(text) || optionLabel(text) ? [...rest, { text: " ", marked: false }, ...line.slice(0, at)] : line;
}

// Mỗi phần tử là một dòng.
function readParagraph(paragraph: Element, label: string, media: MediaReader): Char[][] {
  const chars: Char[] = [...label, ...(label ? " " : "")].map((text) => ({ text, marked: false }));
  const floating: Char[] = [];
  readInline(paragraph, chars, floating, media);
  const lines: Char[][] = [[]];
  for (const c of chars) {
    if (c.text === "\n") lines.push([]);
    else lines.at(-1)!.push(c);
  }
  const read = lines.map(labelFirst);
  if (floating.length === 0) return read;
  // Hình neo ở dòng đáp án A đã có chữ là hình của câu hỏi, nên đặt trước các đáp án.
  const first = lineText(read[0]!);
  const isAboveOptions = optionLabel(first) === "A" && !/^\*?\s*A\s*[.):]$/.test(first);
  return isAboveOptions ? [floating, ...read] : [...read, floating];
}

interface BodyReader {
  label: (properties: Element | undefined) => string;
  // Bảng ngân hàng câu hỏi gần nhất. Bảng sau cùng số cột, không có tiêu đề là phần nối tiếp.
  bank: BankColumns | null;
  lastNumber: number;
  media: MediaReader;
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
    if (node.nodeName === "w:p") return readParagraph(node, reader.label(child(node, "w:pPr")), reader.media);
    if (node.nodeName === "w:tbl") return readTable(node, reader);
    if (["w:sdt", "w:sdtContent", "w:ins"].includes(node.nodeName)) return readBody(node, reader);
    return [];
  });
}

function unzip(
  bytes: Uint8Array,
  isWanted: (name: string) => boolean,
  limit: number,
): Record<string, Uint8Array> {
  // File .doc đời cũ bắt đầu bằng D0 CF 11 E0.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    throw new DocxError("Đây là file .doc cũ hoặc file có mật khẩu. Hãy mở bằng Word và lưu lại thành .docx.");
  }
  let size = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (file) => {
        if (!isWanted(file.name)) return false;
        size += file.originalSize;
        if (size > limit) throw new DocxError("File Word quá lớn.");
        return true;
      },
    });
  } catch (error) {
    if (error instanceof DocxError) throw error;
    throw new DocxError("Không mở được file. Hãy kiểm tra đây có phải file Word (.docx) không.");
  }
  return files;
}

// Mã liên kết trong file -> đường dẫn trong file nén, chỉ gồm hình và đối tượng nhúng.
function mediaPaths(relationships: Element | undefined): Map<string, string> {
  const paths = new Map<string, string>();
  for (const relation of children(relationships, "Relationship")) {
    const [id, target, type] = ["Id", "Target", "Type"].map((name) => attribute(relation, name) ?? "") as [string, string, string];
    if (attribute(relation, "TargetMode") === "External" || !/\/(?:image|oleObject)$/.test(type)) continue;
    paths.set(id, target.startsWith("/") ? target.slice(1) : `word/${target}`);
  }
  return paths;
}

// Đọc file Word thành chữ để đưa vào parseExam. Dùng được cho cả đề lẫn file đáp án.
export function readDocx(bytes: Uint8Array): FileText {
  const files = unzip(bytes, (name) => PARTS.includes(name), MAX_XML_BYTES);
  if (!files["word/document.xml"]) throw new DocxError("Đây không phải file Word (.docx).");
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
  const paths = mediaPaths(xml(RELATIONSHIPS));
  const wanted = new Set(paths.values());
  const mediaFiles = wanted.size === 0 ? {} : unzip(bytes, (name) => wanted.has(name), MAX_MEDIA_BYTES);
  const media = new MediaReader((id) => mediaFiles[paths.get(id ?? "") ?? ""]);
  const text = markedText(readBody(body, { label, bank: null, lastNumber: 0, media })).join("\n");

  const warnings: string[] = [];
  const count = (placeholder: string) => text.split(placeholder).length - 1;
  if (count(IMAGE_TEXT) > 0) {
    warnings.push(
      `File có ${count(IMAGE_TEXT)} hình chưa đọc được (hình ghép từ Shape, biểu đồ hoặc dạng WMF/EMF), vị trí được ghi là ${IMAGE_TEXT}. Trong Word, hãy cắt hình rồi dán lại dạng Picture (PNG)`,
    );
  }
  if (count(FORMULA_TEXT) > 0) {
    warnings.push(`File có ${count(FORMULA_TEXT)} công thức chưa đọc được, vị trí được ghi là ${FORMULA_TEXT}`);
  }
  return { text, warnings, images: [...media.images.values()] };
}
