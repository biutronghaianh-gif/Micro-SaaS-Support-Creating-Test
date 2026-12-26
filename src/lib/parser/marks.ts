import { inlineOptionsAt, optionLabel, questionStart, splitOptions } from "./lines";

export interface Char {
  text: string;
  marked: boolean;
}

// Màu tô thật sự, dạng "ffff00". Nền trắng hoặc xám thường đi theo chữ chép từ web
// hay kẻ bảng nên không tính.
export function isVividColor(hex: string): boolean {
  if (!/^[0-9a-f]{6}$/i.test(hex)) return false;
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(...rgb) - Math.min(...rgb) >= 60;
}

// Gộp khoảng trắng để vị trí trong chuỗi khớp với cách parseExam đọc từng dòng.
function collapse(line: readonly Char[]): Char[] {
  const result: Char[] = [];
  for (const c of line) {
    if (/^\s$/u.test(c.text)) {
      if (result.length > 0 && result.at(-1)!.text !== " ") result.push({ text: " ", marked: false });
    } else for (const text of c.text) result.push({ text, marked: c.marked });
  }
  if (result.at(-1)?.text === " ") result.pop();
  return result;
}

// Đáp án được coi là tô màu khi chữ cái, hoặc ít nhất nửa nội dung, có tô.
// Tô một từ khóa trong đáp án thì không tính.
function isMarkedOption(label: readonly Char[], content: readonly Char[]): boolean {
  const letter = label.find((c) => /[A-H]/.test(c.text));
  const visible = content.filter((c) => c.text !== " ");
  return (
    letter?.marked === true ||
    (visible.length > 0 && visible.filter((c) => c.marked).length * 2 >= visible.length)
  );
}

// Thêm dấu * trước các đáp án được tô màu, để parseExam đọc như đề gõ tay.
export function starHighlighted(input: readonly (readonly Char[])[]): string[] {
  const lines = input.map(collapse);
  // Theo đơn vị UTF-16, để khớp với vị trí mà biểu thức chính quy trả về.
  const units = lines.map((line) =>
    line.flatMap((c) => c.text.split("").map((text) => ({ text, marked: c.marked }))),
  );
  const texts = units.map((line) => line.map((c) => c.text).join(""));

  return texts.map((text, i) => {
    const from = optionLabel(text) !== null ? 0 : inlineOptionsAt(text);
    if (from === null || !units[i]!.some((c) => c.marked)) return text;

    const later = new Set<string>();
    for (const next of texts.slice(i + 1, i + 40)) {
      const label = optionLabel(next);
      if (label === "A" || questionStart(next)) break;
      if (label !== null) later.add(label);
    }
    const parts = splitOptions(text.slice(from), later);
    let result = text;
    // Chèn từ cuối lên để các vị trí phía trước không bị lệch.
    for (let p = parts.length - 1; p >= 0; p--) {
      const { start, contentStart, starred } = parts[p]!;
      const end = parts[p + 1]?.start ?? text.length - from;
      const label = units[i]!.slice(from + start, from + contentStart);
      const content = units[i]!.slice(from + contentStart, from + end);
      if (!starred && isMarkedOption(label, content)) {
        result = `${result.slice(0, from + start)}*${result.slice(from + start)}`;
      }
    }
    return result;
  });
}
