// Định dạng trong nội dung câu được ghi ngay trong chữ: "pl[u]ay[/u]ed", "2[sup]10[/sup]",
// "H[sub]2[/sub]O". Không dùng <u>, <sup> vì đề Tin học có câu hỏi về chính các thẻ HTML đó.
export type RichTag = "u" | "sup" | "sub";

export type RichNode = string | { tag: RichTag; children: RichNode[] };

const PAIR = /\[(u|sup|sub)\]([\s\S]*?)\[\/\1\]/;

// Thẻ gõ thiếu nửa đóng hoặc nửa mở được giữ nguyên là chữ.
export function parseRichText(text: string): RichNode[] {
  const match = PAIR.exec(text);
  if (!match) return text === "" ? [] : [text];
  const before = text.slice(0, match.index);
  return [
    ...(before === "" ? [] : [before]),
    { tag: match[1] as RichTag, children: parseRichText(match[2]!) },
    ...parseRichText(text.slice(match.index + match[0].length)),
  ];
}

const plain = (nodes: readonly RichNode[]): string =>
  nodes.map((node) => (typeof node === "string" ? node : plain(node.children))).join("");

export const plainText = (text: string): string => plain(parseRichText(text));
export const hasFormat = (text: string): boolean => PAIR.test(text);
