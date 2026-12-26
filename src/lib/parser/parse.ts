import { findRanges } from "@/lib/passage";
import { plainText } from "@/lib/rich-text";
import { chapterHeading, chapterLabels, chapterLine } from "./chapter";
import { isFixedOption } from "./fixed";
import {
  answerLine,
  answerOnly,
  explanationStart,
  fixedLine,
  inlineOptionsAt,
  isEnd,
  isHeading,
  isImageLine,
  isManyCodesRow,
  isSharedIntro,
  joinLines,
  type Line,
  optionLabel,
  type QuestionStart,
  questionStart,
  splitOptions,
  startsNewSection,
  takeAnswerTable,
  takeTags,
  toLines,
} from "./lines";
import type { ParsedQuestion, ParseOptions, ParseResult, SharedPassage, UnassignedText } from "./types";

interface Block {
  number: number;
  line: number;
  lines: Line[];
}

const hasOptionStart = (text: string) => optionLabel(text) === "A" || inlineOptionsAt(text) !== null;

function splitBlocks(lines: readonly Line[]): { preamble: Line[]; blocks: Block[] } {
  const starts = lines.map((l) => questionStart(l.text));
  const labelledExam = starts.some((s) => s?.labelled);

  // Dòng có số được coi là chắc chắn khi đáp án A xuất hiện trước dòng có số kế tiếp.
  const strong: boolean[] = [];
  const lastStrong = new Map<number, number>();
  let optionAhead = false;
  for (let i = lines.length - 1; i >= 0; i--) {
    const start = starts[i];
    if (hasOptionStart(start?.content ?? lines[i]!.text)) optionAhead = true;
    strong[i] = start !== null && optionAhead;
    if (!start) continue;
    if (optionAhead && !lastStrong.has(start.number)) lastStrong.set(start.number, i);
    optionAhead = false;
  }

  const preamble: Line[] = [];
  const blocks: Block[] = [];
  let hasOptions = false;
  let inExplanation = false;

  // "1." có thể là câu mới, cũng có thể là một ý trong câu hỏi hoặc trong lời giải.
  const opensQuestion = (start: QuestionStart, i: number): boolean => {
    if (start.labelled) return true;
    const current = blocks.at(-1);
    const isNext = start.number === (current?.number ?? 0) + 1;
    if (labelledExam) return current !== undefined && isNext && hasOptions && strong[i]!;
    if (!current) return true;
    if (inExplanation) return isNext && strong[i]!;
    if (hasOptions) {
      return isNext || (strong[i]! && (start.number > current.number || start.number === 1));
    }
    return isNext && (strong[i]! || (lastStrong.get(start.number) ?? -1) < i);
  };

  lines.forEach((line, i) => {
    const start = starts[i];
    if (start && opensQuestion(start, i)) {
      blocks.push({
        number: start.number,
        line: line.number,
        lines: [{ ...line, text: start.content }],
      });
      hasOptions = hasOptionStart(start.content);
      inExplanation = false;
      return;
    }
    const block = blocks.at(-1);
    (block?.lines ?? preamble).push(line);
    if (hasOptionStart(line.text)) hasOptions = true;
    if (explanationStart(line.text) !== null) inExplanation = true;
  });
  return { preamble, blocks };
}

interface RawOption {
  label: string;
  starred: boolean;
  texts: string[];
}

interface RawQuestion {
  content: string;
  options: RawOption[];
  // Chữ cái ở các dòng "Đáp án: ..." trong câu.
  answers: string[];
  fixedLetters: string[];
  shuffleOptions: boolean;
  chapter: string | null;
  explanation: string;
  // Hình nằm dưới đáp án cuối đã được đưa lên nội dung câu.
  movedImage: boolean;
  leftover: Line[];
}

// Dòng đáp án đầu tiên. Với hội thoại "A: ... B: ..." trong câu hỏi thì các chữ cái
// bắt đầu lại từ A, nên lấy lần cuối cùng có A rồi tới B.
function firstOptionLine(lines: readonly Line[]): number {
  const labels = lines.map((l) => optionLabel(l.text));
  const restart = labels
    .map(
      (label, i) =>
        label === "A" &&
        (labels.slice(i + 1).find((l) => l !== null) === "B" ||
          splitOptions(lines[i]!.text, new Set()).length > 1),
    )
    .lastIndexOf(true);
  return restart >= 0 ? restart : labels.findIndex((label) => label !== null);
}

// Đưa "A. ..." nằm giữa dòng câu hỏi xuống dòng riêng.
function breakInlineOptions(lines: readonly Line[]): Line[] {
  if (lines.some((l) => optionLabel(l.text) === "A")) return [...lines];
  const i = lines.findIndex((l) => inlineOptionsAt(l.text) !== null);
  if (i < 0) return [...lines];
  const line = lines[i]!;
  const at = inlineOptionsAt(line.text)!;
  return [
    ...lines.slice(0, i),
    { ...line, text: line.text.slice(0, at).trim() },
    { ...line, text: line.text.slice(at).trim(), afterBlank: false },
    ...lines.slice(i + 1),
  ];
}

function readBlock(input: Block): RawQuestion {
  const fixed = input.lines.flatMap((l, i) => (i > 0 && fixedLine(l.text)) || []);
  const chapter = input.lines.flatMap((l, i) => (i > 0 && chapterLine(l.text)) || [])[0] ?? null;
  const block = {
    ...input,
    lines: input.lines.filter((l, i) => i === 0 || !(fixedLine(l.text) || chapterLine(l.text))),
  };
  const explainAt = block.lines.findIndex((l) => explanationStart(l.text) !== null);
  const body = breakInlineOptions(explainAt < 0 ? block.lines : block.lines.slice(0, explainAt));
  const tail = explainAt < 0 ? [] : block.lines.slice(explainAt);

  const found = firstOptionLine(body);
  const optionsAt = found < 0 ? body.length : found;
  const options: RawOption[] = [];
  const answers: string[] = [];
  const explanation: string[] = [];
  const leftover: Line[] = [];
  const contentLines: string[] = [];

  // Câu không có đáp án để đánh dấu chỗ kết thúc, nên dừng ở đề mục như "HẾT", "PHẦN II".
  const headingAt = found < 0 ? body.findIndex((l, i) => i > 0 && isHeading(l.text)) : -1;
  if (headingAt > 0) leftover.push(...body.slice(headingAt));

  // Trước khi có đáp án, chỉ dòng "Đáp án: B" có đúng chữ cái mới không phải nội dung câu.
  for (const line of body.slice(0, headingAt > 0 ? headingAt : optionsAt)) {
    const answer = answerLine(line.text);
    if (answer && answer.rest === "" && contentLines.length > 0) answers.push(...answer.letters);
    else contentLines.push(line.text);
  }

  let answered = false;
  let movedImage = false;
  const rest = body.slice(optionsAt);
  rest.forEach((line, i) => {
    const last = options.at(-1);
    const answer = answerLine(line.text);
    if (answer) {
      answered = true;
      answers.push(...answer.letters);
      const inline = explanationStart(answer.rest);
      const chosen = options.find((o) => o.label === answer.letters[0]);
      if (inline !== null) explanation.push(inline);
      else if (answer.rest !== chosen?.texts.join(" ")) explanation.push(answer.rest);
      return;
    }
    const label = optionLabel(line.text);
    // Khi đã đủ A–D mà gặp lại "B." thì đó là đề mục, ví dụ "B. PHẦN TỰ LUẬN".
    const isOption =
      label !== null && !answered && leftover.length === 0 && (options.length < 4 || label > last!.label);
    if (isOption) {
      const later = new Set(rest.slice(i + 1).flatMap((l) => optionLabel(l.text) ?? []));
      for (const part of splitOptions(line.text, later)) {
        options.push({ label: part.label, starred: part.starred, texts: [part.text] });
      }
      return;
    }
    const moreOptions =
      !answered && rest.slice(i + 1).some((l) => (optionLabel(l.text) ?? "") > (last?.label ?? ""));
    // Hình dưới đáp án cuối thường là hình của cả câu, trừ khi các đáp án trước cũng có hình riêng ở dưới.
    if (
      isImageLine(line.text) &&
      !answered &&
      !moreOptions &&
      leftover.length === 0 &&
      options.length >= 2 &&
      last!.texts.join("") !== "" &&
      !options.slice(0, -1).some((o) => o.texts.some(isImageLine))
    ) {
      contentLines.push(line.text);
      movedImage = true;
      return;
    }
    const continues =
      !answered &&
      leftover.length === 0 &&
      (last!.texts.join("") === "" ||
        moreOptions ||
        !(line.afterBlank || /^[\p{Lu}*]/u.test(line.text) || startsNewSection(line.text)));
    if (continues) last!.texts.push(line.text);
    else leftover.push(line);
  });

  let newSection = false;
  tail.forEach((line, i) => {
    if (i === 0) {
      explanation.push(explanationStart(line.text)!);
      return;
    }
    newSection ||= startsNewSection(line.text);
    const answer = answerLine(line.text);
    if (newSection) leftover.push(line);
    else if (answer && answer.letters.length > 0) {
      answers.push(...answer.letters);
      explanation.push(answer.rest);
    } else explanation.push(line.text);
  });

  return {
    content: joinLines(contentLines),
    options,
    answers,
    fixedLetters: fixed.flatMap((f) => f.letters),
    shuffleOptions: !fixed.some((f) => f.wholeQuestion),
    chapter,
    explanation: joinLines(explanation),
    movedImage,
    leftover,
  };
}

const NO_ANSWER = "chưa xác định được đáp án đúng";
const FORMULA = /\[math\]|\$[^$]+\$|\\\(|\\\[|\\(?:frac|sqrt|int|sum|vec|lim)\b/;

function buildQuestion(raw: RawQuestion, index: number, tableAnswers: ReadonlySet<string>) {
  const warnings: string[] = [];
  const { content, difficulty } = takeTags(raw.content);
  const options = raw.options.map((o) => ({ ...o, content: joinLines(o.texts) }));
  const typedLabels = options.map((o) => o.label);

  if (content === "") warnings.push("thiếu nội dung câu hỏi");
  if (options.length < 2) {
    warnings.push(
      /^[a-d]\).*\n[a-d]\)/mu.test(content)
        ? "có vẻ là câu đúng/sai, hiện chưa hỗ trợ"
        : "có ít hơn 2 đáp án",
    );
  }
  if (raw.movedImage) warnings.push("có hình nằm dưới đáp án cuối, đã đưa lên nội dung câu, hãy kiểm tra");
  if (options.some((o) => o.content === "")) warnings.push("có đáp án bị trống");
  if (typedLabels.some((label, i) => label !== String.fromCharCode(65 + i))) {
    warnings.push(`chữ cái đáp án không theo thứ tự (${typedLabels.join(", ")})`);
  }

  // Các nguồn mâu thuẫn nhau thì để trống cho giáo viên chọn, không đoán.
  const starred = options.filter((o) => o.starred).map((o) => o.label);
  const letters = [...new Set([...starred, ...raw.answers, ...tableAnswers])].sort();
  const chosen = options.filter((o) => o.label === letters[0]);
  let correct: (typeof options)[number] | null = null;
  if (letters.length === 0) {
    if (options.length >= 2) warnings.push(NO_ANSWER);
  } else if (letters.length > 1) {
    warnings.push(`có nhiều đáp án đúng khác nhau (${letters.join(", ")})`);
  } else if (chosen.length !== 1) {
    warnings.push(`không xác định được đáp án ${letters[0]} trong câu`);
  } else correct = chosen[0]!;

  const question: ParsedQuestion = {
    order_index: index + 1,
    content,
    question_type: "single_choice",
    difficulty,
    has_formula: [content, raw.explanation, ...options.map((o) => o.content)].some((t) =>
      FORMULA.test(t),
    ),
    explanation: raw.explanation || null,
    options: options.map((o, i) => ({
      label: String.fromCharCode(65 + i),
      content: o.content,
      is_correct: o === correct,
      is_fixed: raw.fixedLetters.includes(o.label) || isFixedOption(plainText(o.content)),
    })),
    shuffle_options: raw.shuffleOptions,
    warning: null,
  };
  return { question, warnings };
}

const DURATION = /thời gian(?: làm bài)?\s*:?\s*(\d{1,3})\s*(?:phút|p(?!\p{L}))/iu;
const SUBJECT = /(?<!\p{L}|chuyên )môn(?: thi| học)?\s*:\s*([^–|;(]+?)(?=\s*(?:[-–|;(]|thời gian|lớp|khối|$))/iu;
const TITLE = /^((?:bộ đề|ngân hàng (?:đề|câu hỏi)).*|(?:đề|bài)\s+(?:thi|kiểm tra|cương|ôn|luyện|khảo sát|tham khảo|minh họa|số).*|(?:kiểm tra|ôn tập).*)/iu;
// Đầu đề hai cột dán từ Word: "SỞ GD&ĐT ... ĐỀ THI THỬ ..."
const TITLE_IN_LINE = /\s((?:ĐỀ|BÀI) (?:THI|KIỂM TRA|ÔN|LUYỆN|KHẢO SÁT|THAM KHẢO|MINH HỌA).*)/u;

// Phần học sinh điền và mã đề đã có sẵn trong mẫu in.
const NAME_BOX = /^(?:họ (?:và |, ?)?tên|họ tên|lớp|sbd|số báo danh|mã đề)(?: (?:thí sinh|học sinh|thi))?\s*[.:…_]/iu;

function readMeta(preamble: readonly Line[]) {
  const texts = preamble.map((l) => plainText(l.text));
  // Những dòng đã được đọc, để không báo là chữ không thuộc câu nào.
  const used = new Set(preamble.filter((_, i) => NAME_BOX.test(texts[i]!)));
  const find = (pattern: RegExp) => {
    const i = texts.findIndex((t) => pattern.exec(t)?.[1]);
    if (i < 0) return undefined;
    used.add(preamble[i]!);
    return pattern.exec(texts[i]!)![1];
  };
  const duration = Number(find(DURATION) ?? 0);
  const meta = {
    title: find(TITLE) ?? find(TITLE_IN_LINE) ?? null,
    subject: find(SUBJECT)?.trim() ?? null,
    duration_minutes: duration > 0 ? duration : null,
  };
  return { meta, used };
}

// Tách lời dẫn và đoạn văn dùng chung ra khỏi phần chữ đứng trước một câu.
function splitPassage(lines: readonly Line[]): { before: Line[]; passage: Line[]; after: Line[] } {
  const at = lines.findIndex(
    (l) => !isHeading(l.text) && (isSharedIntro(l.text) || findRanges(l.text).length > 0),
  );
  if (at < 0) return { before: [...lines], passage: [], after: [] };
  let end = lines.length;
  while (isHeading(lines[end - 1]!.text)) end--;
  return { before: lines.slice(0, at), passage: lines.slice(at, end), after: lines.slice(end) };
}

// Lời dẫn dài có thể bị ngắt thành vài dòng, còn số câu ở sâu trong đoạn văn thì không tính.
const INTRO_LINES = 3;

const quote = (text: string) => (text.length > 60 ? `${text.slice(0, 60).trimEnd()}…` : text);

// Phần đầu đề thường chỉ là tên trường, họ tên. Dài hơn mức này thì có thể là đoạn văn.
const LONG_PREAMBLE_LINE = 200;

export interface AnswerSource {
  letters: Map<number, Set<string>>;
  explanations: Map<number, string>;
  warnings: string[];
}

// Đọc phần đáp án để riêng: bảng đáp án, danh sách "Câu 1: B", lời giải từng câu,
// hoặc chính đề đó nhưng đã đánh dấu đáp án.
export function readAnswers(input: string): AnswerSource {
  const lines = toLines(input);
  const { entries, rest } = takeAnswerTable(lines, true);
  const letters = new Map<number, Set<string>>();
  const explanations = new Map<number, string>();
  const add = (n: number, letter: string) =>
    letters.set(n, (letters.get(n) ?? new Set()).add(letter));

  for (const { number, letter } of entries) add(number, letter);
  for (const block of splitBlocks(rest).blocks) {
    const raw = readBlock(block);
    const found = [...raw.answers, ...raw.options.filter((o) => o.starred).map((o) => o.label)];
    let explanation = raw.explanation;
    if (raw.options.length < 2) {
      // Dòng đầu là "B", hoặc một dòng của lời giải kết luận "Chọn B".
      for (const [i, line] of block.lines.entries()) {
        const text = i === 0 ? line.text : line.text.replace(/^(?!(?:=> ?)?chọn ).*/iu, "");
        const answer = answerLine(text) ?? answerOnly(text);
        if (!answer) continue;
        found.push(...answer.letters);
        if (i === 0) explanation ||= answer.rest;
      }
    }
    for (const letter of found) add(block.number, letter);
    if (explanation !== "") explanations.set(block.number, explanation);
  }

  const warnings: string[] = [];
  if (lines.some((l) => isManyCodesRow(l.text))) {
    warnings.push("Phần đáp án riêng có nhiều cột cho nhiều mã đề, hãy chỉ giữ cột của đề này");
  } else if (letters.size === 0) warnings.push("Không đọc được đáp án nào trong phần đáp án riêng");
  return { letters, explanations, warnings };
}

// Đề mục chương áp dụng cho các câu đứng sau, tới đề mục kế tiếp.
function readChapters(preamble: readonly Line[], raws: readonly RawQuestion[]): (string | null)[] {
  const headingsIn = (lines: readonly Line[]) => lines.flatMap((l) => chapterHeading(l.text) ?? []);
  const opening = headingsIn(preamble);
  const headings = [...opening];
  // Nhiều chương liền nhau ở đầu đề là mục lục, không phải đề mục của câu đầu tiên.
  let current = opening.length === 1 ? opening[0]! : null;
  const raw = raws.map((question) => {
    const chapter = question.chapter ?? current;
    const next = headingsIn(question.leftover);
    headings.push(...next);
    current = next.at(-1) ?? current;
    return chapter;
  });
  return chapterLabels(raw, headings, preamble.map((l) => l.text));
}

// Đọc đề dán theo mẫu, không dùng AI. Không ném lỗi: chỗ nào không chắc thì thành cảnh báo.
export function parseExam(input: string, options: ParseOptions = {}): ParseResult {
  const { entries, rest } = takeAnswerTable(toLines(input));
  const { preamble, blocks } = splitBlocks(rest);
  const raws = blocks.map(readBlock);
  const separate = options.answers === undefined ? null : readAnswers(options.answers);
  const warnings: string[] = [...(options.warnings ?? []), ...(separate?.warnings ?? [])];
  const unassigned: UnassignedText[] = [];

  const passages: SharedPassage[] = [];

  // Tìm đoạn dùng chung đứng ngay trước câu blocks[next]. Trả về phần chữ còn lại.
  const takePassage = (lines: readonly Line[], next: number): Line[] => {
    const { before, passage, after } = splitPassage(lines);
    const first = blocks[next];
    if (passage.length === 0 || !first) return [...lines];
    const intro = passage.slice(0, INTRO_LINES).map((l) => l.text).join(" ");
    const range = findRanges(intro).find((r) => r.from <= first.number && first.number <= r.to);
    let to = next;
    while (
      to + 1 < blocks.length &&
      (range
        ? blocks[to + 1]!.number === blocks[to]!.number + 1 && blocks[to + 1]!.number <= range.to
        : raws[to]!.leftover.length === 0)
    ) {
      to++;
    }
    const covered = blocks.slice(next, to + 1);
    const text = joinLines(passage.map((l) => l.text));
    passages.push({ line: passage[0]!.number, text, from: next, to, numbers: covered.map((b) => b.number) });
    if (!range) {
      warnings.push(
        `Dòng ${passage[0]!.number}: đề không ghi rõ phần "${quote(plainText(passage[0]!.text))}" dùng cho câu nào, tạm in kèm câu ${first.number} đến ${covered.at(-1)!.number}. Hãy kiểm tra lại`,
      );
    }
    return [...before, ...after];
  };

  const setAside = (all: readonly Line[], where: string, shouldWarn: (l: Line) => boolean) => {
    const lines = all.filter((l) => chapterHeading(l.text) === null);
    // Sau chữ "Hết" chỉ còn phần ký tên.
    const end = lines.findIndex((l) => isEnd(l.text));
    if (lines.length === 0) return;
    unassigned.push({ line: lines[0]!.number, text: lines.map((l) => l.text).join("\n") });
    const first = lines.slice(0, end < 0 ? undefined : end).find(shouldWarn);
    if (first) {
      warnings.push(`Dòng ${first.number} (${where}) không thuộc câu nào: "${quote(plainText(first.text))}"`);
    }
  };

  const chapters = readChapters(preamble, raws);

  // Phần đầu đề chỉ gồm các dòng trước lời dẫn, để không lấy nhầm tên đề trong đoạn văn.
  const header = takePassage(preamble, 0);
  const { meta, used } = readMeta(header);
  setAside(
    header.filter((l) => !used.has(l)),
    "trước câu đầu tiên",
    (l) =>
      (plainText(l.text).length > LONG_PREAMBLE_LINE && !/^(?:ghi chú|lưu ý)/iu.test(l.text)) || (startsNewSection(l.text) && !isHeading(l.text)),
  );
  if (blocks.length === 0) warnings.push('Không tìm thấy câu hỏi nào. Mỗi câu cần bắt đầu bằng "Câu 1:" hoặc "1."');

  const byNumber = new Map<number, RawQuestion[]>();
  blocks.forEach((b, i) => byNumber.set(b.number, [...(byNumber.get(b.number) ?? []), raws[i]!]));
  const isRepeated = (n: number) => (byNumber.get(n)?.length ?? 0) > 1;

  // Câu mà bảng đáp án nói tới. Phần tự luận hay đánh số lại từ 1 nhưng không có
  // đáp án A, B nên bỏ qua được. Hai câu trắc nghiệm trùng số thì không biết là câu nào.
  const tableTarget = (n: number): RawQuestion | undefined => {
    const same = byNumber.get(n) ?? [];
    const candidates = same.length > 1 ? same.filter((r) => r.options.length > 0) : same;
    return candidates.length === 1 ? candidates[0] : undefined;
  };

  const table = new Map<number, Set<string>>();
  for (const { number, letter } of entries) {
    table.set(number, (table.get(number) ?? new Set()).add(letter));
  }
  for (const [number, letters] of separate?.letters ?? []) {
    table.set(number, new Set([...(table.get(number) ?? []), ...letters]));
  }
  const ambiguous = [...table.keys()].filter((n) => byNumber.has(n) && !tableTarget(n));
  if (ambiguous.length > 0) {
    warnings.push(`Số câu bị lặp nên chưa dùng được bảng đáp án cho câu ${ambiguous.join(", ")}`);
  }
  const unknown = [...table.keys()].filter((n) => !byNumber.has(n));
  if (unknown.length > 0) {
    warnings.push(`Bảng đáp án có câu ${unknown.join(", ")} nhưng không tìm thấy câu đó trong đề`);
  }

  const byMessage = new Map<string, string[]>();
  const questions = blocks.map((block, i) => {
    const name = isRepeated(block.number) ? `${block.number} (dòng ${block.line})` : `${block.number}`;
    const raw = raws[i]!;
    const isTarget = tableTarget(block.number) === raw;
    const answers = isTarget ? table.get(block.number) : undefined;
    if (isTarget) raw.explanation ||= separate?.explanations.get(block.number) ?? "";
    const { question, warnings: found } = buildQuestion(raw, i, answers ?? new Set());

    const previous = blocks[i - 1]?.number ?? 0;
    if (block.number !== previous + 1 && block.number !== 1 && i > 0) {
      warnings.push(`Số câu nhảy từ ${previous} sang ${block.number}, kiểm tra xem có thiếu câu không`);
    }
    setAside(takePassage(raw.leftover, i + 1), `sau câu ${block.number}`, (l) => !isHeading(l.text));

    if (found.length > 0) {
      const text = found.join("; ");
      question.warning = text.charAt(0).toUpperCase() + text.slice(1);
    }
    for (const message of found) byMessage.set(message, [...(byMessage.get(message) ?? []), name]);
    return question;
  });

  for (const [message, names] of byMessage) {
    const who = names.length > 1 && names.length === questions.length ? `Tất cả ${names.length} câu` : `Câu ${names.join(", ")}`;
    warnings.push(`${who} ${message}`);
  }

  return {
    exam: { exam_meta: { ...meta, detected_warnings: warnings }, questions },
    chapters,
    passages,
    unassigned,
  };
}
