// Định dạng trong nội dung câu được ghi ngay trong chữ: "pl[u]ay[/u]ed", "2[sup]10[/sup]",
// "H[sub]2[/sub]O". Không dùng <u>, <sup> vì đề Tin học có câu hỏi về chính các thẻ HTML đó.
//
// Công thức là LaTeX trong [math]...[/math]. Không dùng $...$ vì đề Excel có $A$1.
// Hình là [hình:id:rộngxcao], kích thước in theo px. Dữ liệu hình nằm ở src/lib/exam/images.ts.
export type RichTag = "u" | "sup" | "sub";

export type RichNode =
  | string
  | { tag: RichTag; children: RichNode[] }
  | { tag: "math"; latex: string }
  | { tag: "image"; id: string; width: number; height: number };

const TOKEN =
  /\[(u|sup|sub)\]([\s\S]*?)\[\/\1\]|\[math\]([\s\S]*?)\[\/math\]|\[hình:([0-9a-f]{16}):(\d{1,4})x(\d{1,4})\]/;

export const mathTag = (latex: string) => `[math]${latex}[/math]`;
export const imageTag = (id: string, width: number, height: number) => `[hình:${id}:${width}x${height}]`;

function node(match: RegExpExecArray): RichNode {
  if (match[1]) return { tag: match[1] as RichTag, children: parseRichText(match[2]!) };
  if (match[4]) return { tag: "image", id: match[4], width: Number(match[5]), height: Number(match[6]) };
  return { tag: "math", latex: match[3]! };
}

// Thẻ gõ thiếu nửa đóng hoặc nửa mở được giữ nguyên là chữ.
export function parseRichText(text: string): RichNode[] {
  const match = TOKEN.exec(text);
  if (!match) return text === "" ? [] : [text];
  const before = text.slice(0, match.index);
  return [
    ...(before === "" ? [] : [before]),
    node(match),
    ...parseRichText(text.slice(match.index + match[0].length)),
  ];
}

export const IMAGE_TEXT = "[hình]";
export const FORMULA_TEXT = "[công thức]";

const plain = (nodes: readonly RichNode[]): string =>
  nodes
    .map((n) => {
      if (typeof n === "string") return n;
      if (n.tag === "image") return IMAGE_TEXT;
      return n.tag === "math" ? FORMULA_TEXT : plain(n.children);
    })
    .join("");

export const plainText = (text: string): string => plain(parseRichText(text));
export const hasFormat = (text: string): boolean => TOKEN.test(text);

// Bề ngang ước lượng khi in, tính theo số chữ cái. Nhiều dòng thì là vô hạn.
const PX_PER_LETTER = 8;
function width(nodes: readonly RichNode[]): number {
  return nodes.reduce((sum, n) => {
    if (typeof n === "string") return sum + (n.includes("\n") ? Infinity : n.length);
    if (n.tag === "image") return sum + n.width / PX_PER_LETTER;
    if (n.tag !== "math") return sum + width(n.children);
    return sum + n.latex.replace(/\\[A-Za-z]+/g, "x").replace(/[{}^_&\\]/g, "").length;
  }, 0);
}
export const printedWidth = (text: string): number => width(parseRichText(text));
