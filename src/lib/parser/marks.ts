import {
  answerLine,
  explanationStart,
  inlineOptionsAt,
  isAnswerRow,
  optionLabel,
  questionStart,
  splitOptions,
  startsNewSection,
} from "./lines";

export interface Char {
  text: string;
  marked: boolean;
  underline?: boolean;
  script?: "sup" | "sub" | null;
  // Thuộc thẻ hình hoặc công thức, không phải chữ của giáo viên.
  object?: boolean;
}

// Màu tô thật sự, dạng "ffff00". Nền trắng hoặc xám thường đi theo chữ chép từ web
// hay kẻ bảng nên không tính.
export function isVividColor(hex: string): boolean {
  if (!/^[0-9a-f]{6}$/i.test(hex)) return false;
  const rgb = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return Math.max(...rgb) - Math.min(...rgb) >= 60;
}

// Khoảng trắng dài có gạch chân là chỗ trống để điền.
const MIN_BLANK = 3;

function fillBlanks(line: readonly Char[]): Char[] {
  const isSpace = (c: Char | undefined) => c !== undefined && c.underline === true && /^\s$/u.test(c.text);
  const result: Char[] = [];
  for (let i = 0; i < line.length; ) {
    let end = i;
    while (isSpace(line[end])) end++;
    if (end - i >= MIN_BLANK) {
      result.push(...[..." ______ "].map((text) => ({ text, marked: false })));
      i = end;
    } else result.push(line[i++]!);
  }
  return result;
}

// Gộp khoảng trắng để vị trí trong chuỗi khớp với cách parseExam đọc từng dòng.
function collapse(input: readonly Char[]): Char[] {
  const result: Char[] = [];
  for (const c of fillBlanks(input)) {
    if (/^\s$/u.test(c.text)) {
      if (result.length > 0 && result.at(-1)!.text !== " ") result.push({ ...c, text: " ", marked: false });
    } else for (const text of c.text) result.push({ ...c, text });
  }
  if (result.at(-1)?.text === " ") result.pop();
  return result;
}

// Đáp án được coi là tô màu khi chữ cái, hoặc ít nhất nửa nội dung, có tô.
// Tô một từ khóa trong đáp án thì không tính.
function isMarkedOption(label: readonly Char[], content: readonly Char[]): boolean {
  const letter = label.find((c) => /[A-H]/.test(c.text));
  const visible = content.filter((c) => c.text !== " " && (c.marked || !c.object));
  return (
    letter?.marked === true ||
    (visible.length > 0 && visible.filter((c) => c.marked).length * 2 >= visible.length)
  );
}

interface Insertion {
  at: number;
  text: string;
}

// Các phần nội dung của một dòng, không gồm "Câu 1:", "A." hay "Lời giải:".
function contentRanges(text: string, options: readonly { labelAt: number; from: number; to: number }[]) {
  if (options.length > 0 && optionLabel(text) !== null) return options;
  const content = questionStart(text)?.content ?? explanationStart(text) ?? text;
  return [{ from: text.length - content.length, to: options[0]?.labelAt ?? text.length }, ...options];
}

// Ghi gạch chân, số mũ và chỉ số dưới thành thẻ [u], [sup], [sub].
function formatTags(units: readonly Char[], from: number, to: number, plainLine: boolean): Insertion[] {
  while (from < to && units[from]!.text === " ") from++;
  while (to > from && units[to - 1]!.text === " ") to--;
  const part = units.slice(from, to);
  // Gạch chân cả đáp án thường là cách đánh dấu đáp án đúng, in ra sẽ lộ đáp án.
  // Gạch chân cả dòng thì chỉ là trang trí.
  const underlined = !plainLine && !part.every((c) => c.underline || c.object || c.text === " ");
  const styles = part.map((c) => ({ u: underlined && c.underline === true, script: c.script ?? null }));
  // Không để khoảng trắng ở hai đầu phần có định dạng.
  part.forEach((c, i) => {
    if (c.text !== " ") return;
    const [before, after] = [styles[i - 1]!, styles[i + 1]!];
    styles[i] = { u: styles[i]!.u && before.u && after.u, script: before.script === after.script ? styles[i]!.script : null };
  });

  const result: Insertion[] = [];
  let current: (typeof styles)[number] = { u: false, script: null };
  const change = (at: number, next: typeof current) => {
    let text = "";
    if (current.script && (current.script !== next.script || current.u !== next.u)) text += `[/${current.script}]`;
    if (current.u && !next.u) text += "[/u]";
    if (!current.u && next.u) text += "[u]";
    if (next.script && (current.script !== next.script || current.u !== next.u)) text += `[${next.script}]`;
    if (text !== "") result.push({ at, text });
    current = next;
  };
  styles.forEach((style, i) => change(from + i, style));
  change(to, { u: false, script: null });
  return result;
}

// Thêm dấu * trước các đáp án được tô màu và thẻ định dạng, để parseExam đọc như đề gõ tay.
export function markedText(input: readonly (readonly Char[])[]): string[] {
  const lines = input.map(collapse);
  // Theo đơn vị UTF-16, để khớp với vị trí mà biểu thức chính quy trả về.
  const units = lines.map((line) =>
    line.flatMap((c) => c.text.split("").map((text) => ({ ...c, text }))),
  );
  const texts = units.map((line) => line.map((c) => c.text).join(""));

  return texts.map((text, i) => {
    const line = units[i]!;
    if (!line.some((c) => c.marked || c.underline || c.script)) return text;

    const insertions: Insertion[] = [];
    const options: { labelAt: number; from: number; to: number }[] = [];
    const optionsAt = optionLabel(text) !== null ? 0 : inlineOptionsAt(text);
    if (optionsAt !== null) {
      const later = new Set<string>();
      for (const next of texts.slice(i + 1, i + 40)) {
        const label = optionLabel(next);
        if (label === "A" || questionStart(next)) break;
        if (label !== null) later.add(label);
      }
      const parts = splitOptions(text.slice(optionsAt), later);
      parts.forEach(({ start, contentStart, starred }, p) => {
        const labelAt = optionsAt + start;
        const from = optionsAt + contentStart;
        const to = optionsAt + (parts[p + 1]?.start ?? text.length - optionsAt);
        options.push({ labelAt, from, to });
        if (!starred && isMarkedOption(line.slice(labelAt, from), line.slice(from, to))) {
          insertions.push({ at: labelAt, text: "*" });
        }
      });
    }
    if (!isAnswerRow(text) && answerLine(text) === null) {
      const plainLine = startsNewSection(text);
      for (const { from, to } of contentRanges(text, options)) {
        insertions.push(...formatTags(line, from, to, plainLine));
      }
    }
    // Chèn từ cuối lên để các vị trí phía trước không bị lệch.
    return insertions
      .sort((a, b) => b.at - a.at)
      .reduce((all, { at, text: added }) => all.slice(0, at) + added + all.slice(at), text);
  });
}
