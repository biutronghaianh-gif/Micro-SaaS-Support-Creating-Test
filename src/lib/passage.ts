// Đoạn dùng chung nhắc tới số câu: "questions 3 to 5", chỗ trống "(3) ____". Trộn xong
// số câu thay đổi nên các số này phải đổi theo.

const RANGE =
  /((?<!\p{L})(?:(?:questions?|numbered|câu(?: hỏi)?(?: số)?)\s*(?:from\s+|từ\s+)?|(?:from|từ)\s+)(?:câu\s*)?)(\d{1,3})(\s*(?:to|through|and|đến|tới|và|&|-|–|—)\s*(?:câu\s*)?)(\d{1,3})(?!\d)/giu;

// "(3)", "[3]", hoặc "3 ____"
const MARKER = /([([])(\d{1,3})(?=[)\]])|(?<![\d\p{L}])()(\d{1,3})(?=\s*(?:_{2,}|…|\.{3,}))/gu;
const BLANK = "(?:_{2,}|…|\\.{3,})";
const MARKED_BLANK = new RegExp(`\\d[)\\]]?\\s*${BLANK}|${BLANK}\\s*[(\\[]\\d`, "u");

export interface NumberRange {
  from: number;
  to: number;
}

export function findRanges(text: string): NumberRange[] {
  return [...text.matchAll(RANGE)]
    .map((m) => ({ from: Number(m[2]), to: Number(m[4]) }))
    .filter(({ from, to }) => from <= to);
}

export interface PassageQuestion {
  // Số của câu theo cách ghi trong đoạn.
  number: number;
  content: string;
}

// Bài điền từ: chỗ trống mang số câu. Đoạn văn chỉ đánh số "(1)", "(2)" ở đầu mỗi ý thì không phải.
export function isCloze(passage: string, questions: readonly PassageQuestion[]): boolean {
  const marked = new Set([...passage.matchAll(MARKER)].map((m) => Number(m[2] ?? m[4])));
  const used = questions.filter((q) => marked.has(q.number)).length;
  return (
    used > 0 &&
    used * 2 >= questions.length &&
    (MARKED_BLANK.test(passage) || questions.some((q) => q.content.trim() === ""))
  );
}

// numbers: số cũ -> số mới của các câu dùng đoạn này.
export function renumberPassage(
  passage: string,
  numbers: ReadonlyMap<number, number>,
  cloze: boolean,
): string {
  if (numbers.size === 0) return passage;
  const first = Math.min(...numbers.values());
  const last = Math.max(...numbers.values());
  const ranged = passage.replace(RANGE, (all, head: string, from: string, middle: string, to: string) =>
    numbers.has(Number(from)) || numbers.has(Number(to)) ? `${head}${first}${middle}${last}` : all,
  );
  if (!cloze) return ranged;
  return ranged.replace(MARKER, (all, open: string | undefined, a: string | undefined, _: unknown, b: string) => {
    const moved = numbers.get(Number(a ?? b));
    return moved === undefined ? all : `${open ?? ""}${moved}`;
  });
}
