import { find, read } from "cfb";
import {
  accent,
  arc,
  bigOperator,
  decimalCommas,
  fence,
  functionName,
  join,
  limits,
  matrix,
  scripts,
  stacked,
  symbols,
  text,
} from "./latex";

// Công thức MathType và Equation 3.0: đối tượng OLE chứa dữ liệu nhị phân MTEF bản 5 hoặc 3.
// Mô tả định dạng: docs.wiris.com, mục "MathType MTEF v.5" và "MTEF v.3". Đã đối chiếu cách đọc
// với thư viện Ruby mathtype_to_mathml (giấy phép MIT) của Jure Triglav.

class MtefError extends Error {}

type Node =
  | { type: "char"; face: number; code: number; marks: number[] }
  | { type: "line"; items: Node[] }
  | { type: "pile"; align: number; lines: Node[] }
  | { type: "matrix"; columns: number; cells: Node[] }
  | { type: "template"; selector: number; variation: number; items: Node[] };

// Kiểu chữ của MathType.
const TEXT = [1, 9, 10, 12];
const FUNCTION = 2;
const VECTOR = 7;

// Mẫu của bản 3 đổi sang [mã mẫu, biến thể theo từng số] của bản 5.
const FENCE = [3, 1, 2];
const LOWER_UPPER = [1, 3, 0];
const VERSION_3: Record<number, [selector: number, variations: number[]]> = {
  0: [0, FENCE], 1: [1, FENCE], 2: [2, FENCE], 3: [3, FENCE], 4: [4, FENCE], 5: [5, FENCE], 6: [6, [3]], 7: [7, [3]],
  8: [9, [0x22]], 9: [9, [0x33]], 10: [9, [0x23]], 11: [9, [0x12]], 12: [9, [0x30]],
  13: [10, [0, 1]], 14: [11, [0, 1]], 16: [12, [0, 1]], 17: [13, [0, 1]],
  18: [14, [0x10, 0x10]], 19: [14, [0x20, 0x20]], 20: [14, [0x30, 0x30]],
  21: [15, [1, 1, 1, 5, 5]], 22: [15, [2, 2, 2, 6, 6]], 23: [15, [3, 3, 3, 7, 7]],
  24: [15, [0x41, 0x41, 0x45]], 25: [15, [0x42, 0x46]], 26: [15, [0x43, 0x47]],
  27: [24, [1]], 28: [24, [0]],
  29: [16, [0x40, 0x40, 0x40]], 30: [16, LOWER_UPPER], 31: [17, [0x40, 0x40, 0x40]], 32: [17, LOWER_UPPER],
  33: [18, [0x40, 0x40, 0x40]], 34: [18, LOWER_UPPER], 35: [19, [0x40, 0x40, 0x40]], 36: [19, LOWER_UPPER],
  37: [20, [0x40, 0x40, 0x40]], 38: [20, LOWER_UPPER], 39: [23, [0, 0, 0]], 40: [26, [1, 0]],
  41: [11, [2, 2, 2]], 42: [21, [0, 0, 0]], 43: [22, [0x40, 0x40, 0x40]], 45: [30, FENCE],
  46: [31, [5, 6, 7]], 47: [31, [1, 2, 3]], 48: [37, [0x1e, 0x1e, 0x1e, 0x1e, 0x1e]],
};

// Lồng sâu hơn mức này thì coi là file hỏng, để không tràn ngăn xếp.
const MAX_DEPTH = 60;

class Reader {
  private at = 0;
  private depth = 0;
  private readonly version: number;

  constructor(private readonly bytes: Uint8Array) {
    this.version = this.byte();
    if (this.version !== 5 && this.version !== 3) throw new MtefError("Bản MTEF chưa hỗ trợ.");
    this.skip(4);
    if (this.version === 5) {
      this.string();
      this.skip(1);
    }
  }

  private byte(): number {
    const value = this.bytes[this.at++];
    if (value === undefined) throw new MtefError("Dữ liệu bị cắt.");
    return value;
  }
  private word = () => this.byte() | (this.byte() << 8);
  private skip(count: number) {
    this.at += count;
  }
  private string() {
    while (this.byte() !== 0);
  }
  private unsigned(): number {
    const value = this.byte();
    return value === 255 ? this.word() : value;
  }
  private nudge(options: number) {
    if ((options & 8) === 0) return;
    const [dx, dy] = [this.byte(), this.byte()];
    if (dx === 128 && dy === 128) this.skip(4);
  }
  private ruler() {
    // Có file ghi thêm mã bản ghi 7 trước số điểm dừng.
    if (this.bytes[this.at] === 7) this.skip(1);
    this.skip(this.byte() * 3);
  }

  // Mảng kích thước ghi bằng từng nửa byte, mỗi số kết thúc bằng F.
  private dimensions() {
    let left = this.byte();
    while (left > 0) {
      const value = this.byte();
      for (const nibble of [value >> 4, value & 15]) if (nibble === 15 && left > 0) left--;
    }
  }

  // Đọc tới bản ghi END. Ở lớp ngoài cùng, hết dữ liệu cũng là kết thúc.
  list(top = false): Node[] {
    if (++this.depth > MAX_DEPTH) throw new MtefError("Công thức lồng quá sâu.");
    const nodes: Node[] = [];
    for (;;) {
      if (top && this.at >= this.bytes.length) break;
      const tag = this.byte();
      const type = this.version === 3 ? tag & 15 : tag;
      if (type === 0) break;
      const node = this.record(type, tag >> 4);
      if (node) nodes.push(node);
    }
    this.depth--;
    return nodes;
  }

  private record(type: number, flags: number): Node | null {
    const isNew = this.version === 5;
    const options = type > 6 ? 0 : isNew ? this.byte() : flags;
    if (type <= 6) this.nudge(options);
    switch (type) {
      case 1:
        if (options & 4) this.skip(2);
        if (options & 2) this.ruler();
        return { type: "line", items: options & 1 ? [] : this.list() };
      case 2:
        return this.char(options);
      case 3:
        return this.template();
      case 4: {
        const align = this.byte();
        this.skip(1);
        if (options & 2) this.ruler();
        return { type: "pile", align, lines: this.list() };
      }
      case 5: {
        this.skip(3);
        const rows = this.byte();
        const columns = this.byte();
        this.skip(Math.ceil((rows + 1) / 4) + Math.ceil((columns + 1) / 4));
        return { type: "matrix", columns, cells: this.list().filter((n) => n.type !== "char") };
      }
      case 7:
        this.skip(this.byte() * 3);
        return null;
      case 8:
        if (isNew) {
          this.unsigned();
          this.skip(1);
        } else {
          this.skip(2);
          this.string();
        }
        return null;
      case 9: {
        const size = this.byte();
        this.skip(size === 101 ? 2 : size === 100 ? 3 : 1);
        return null;
      }
      case 10:
      case 11:
      case 12:
      case 13:
      case 14:
        return null;
      case 15:
        this.unsigned();
        return null;
      case 16: {
        const color = this.byte();
        this.skip(color & 1 ? 8 : 6);
        if (color & 4) this.string();
        return null;
      }
      case 17:
        this.unsigned();
        this.string();
        return null;
      case 18:
        this.skip(1);
        this.dimensions();
        this.dimensions();
        for (let left = this.byte(); left > 0; left--) if (this.byte() !== 0) this.skip(1);
        return null;
      case 19:
        this.string();
        return null;
      default:
        if (type < 100) throw new MtefError(`Bản ghi lạ: ${type}`);
        this.skip(this.unsigned());
        return null;
    }
  }

  private char(options: number): Node {
    const isNew = this.version === 5;
    const face = this.byte() - 128;
    // Không có mã ký tự thì không biết là chữ gì, vì vị trí trong phông tùy từng phông.
    if (isNew && options & 0x20) throw new MtefError("Ký tự không có mã.");
    let code = this.word();
    // Khoảng trắng của bản 3 nằm ở EB00–EB08, bản 5 dùng vùng đó cho mũi tên.
    if (!isNew && code >= 0xeb00 && code <= 0xeb08) code += 0x400;
    if (isNew) this.skip(options & 4 ? 1 : options & 0x10 ? 2 : 0);
    const marks: number[] = [];
    if (options & (isNew ? 1 : 2)) {
      for (let tag = this.byte(); tag !== 0; tag = this.byte()) {
        if ((isNew ? tag : tag & 15) !== 6) throw new MtefError("Dấu của ký tự bị hỏng.");
        this.nudge(isNew ? this.byte() : tag >> 4);
        marks.push(this.byte());
        if (!isNew) this.skip(1);
      }
    }
    return { type: "char", face, code, marks };
  }

  private template(): Node {
    let selector = this.byte();
    let variation = this.byte();
    if (this.version === 5) {
      if (variation & 0x80) variation = (variation & 0x7f) | (this.byte() << 8);
    } else if (selector === 15 || selector === 44) {
      const script = [28, 27, 29][variation];
      if (script === undefined) throw new MtefError("Chỉ số bị hỏng.");
      variation = selector === 44 ? 1 : 0;
      selector = script;
    } else {
      const known = VERSION_3[selector];
      if (!known) throw new MtefError(`Mẫu lạ: ${selector}`);
      variation = known[1][variation] ?? known[1][0]!;
      selector = known[0];
    }
    this.skip(1);
    return { type: "template", selector, variation, items: this.list() };
  }
}

// Mã riêng của MathType, nằm ở vùng Private Use của Unicode.
const PRIVATE: Record<number, string> = {
  0xe932: "\\lesssim", 0xe933: "\\gtrsim", 0xe90b: "\\supseteqq", 0xe90c: "\\subseteqq", 0xe98f: "\\cdot",
  0xea06: "\\nleqq", 0xea07: "\\ngeqq", 0xea0b: "\\nsupseteqq", 0xea0c: "\\nsubseteqq", 0xea34: "\\lneqq",
  0xea35: "\\gneqq", 0xea42: "\\nsubseteq", 0xea43: "\\nsupseteq", 0xea44: "\\subsetneqq", 0xea45: "\\supsetneqq",
  0xeb01: "\\rightleftarrows", 0xeb02: "\\nearrow", 0xeb05: "\\searrow",
  0xed10: "d", 0xed11: "e", 0xed12: "i", 0xed13: "j", 0xed16: "D", 0xee19: "''''",
  0xef00: "", 0xef01: "", 0xef02: "\\,", 0xef03: "\\:", 0xef04: "\\;", 0xef05: "\\quad", 0xef06: "\\qquad",
  0xef07: "", 0xef08: "\\,", 0xef09: "\\!", 0xef0a: "\\!",
};

function withMark(body: string, mark: number): string {
  const over: Record<number, string> = {
    2: "\\dot", 3: "\\ddot", 4: "\\dddot", 12: "\\overleftarrow", 13: "\\overleftrightarrow",
    14: "\\overrightharpoon", 16: "\\sout", 15: "\\overleftharpoon", 21: "\\xcancel", 22: "\\cancel", 23: "\\bcancel",
    24: "\\ddddot", 29: "\\underline", 30: "\\utilde", 33: "\\underrightarrow", 34: "\\underleftarrow",
    35: "\\underleftrightarrow", 36: "\\underrightarrow", 37: "\\underleftarrow",
  };
  if (over[mark]) return `${over[mark]}{${body}}`;
  switch (mark) {
    case 5:
    case 6:
      return body + "'".repeat(mark - 4);
    case 18:
      return `${body}'''`;
    case 7:
      return join(["\\backprime", body]);
    case 8:
      return accent("tilde", body);
    case 9:
      return accent("hat", body);
    case 10:
      return body === "=" ? "\\ne" : body === "\\in" ? "\\notin" : /^[A-Za-z0-9]$/.test(body) ? `\\cancel{${body}}` : `\\not${body}`;
    case 11:
      return accent("arrow", body);
    case 17:
      return accent("bar", body);
    case 19:
      return arc(body);
    case 20:
      return `\\overset{\\smile}{${body}}`;
    case 25:
      return `\\underset{\\cdot}{${body}}`;
    case 26:
      return `\\underset{\\cdot\\cdot}{${body}}`;
    case 27:
    case 28:
      return `\\underset{\\cdots}{${body}}`;
    case 31:
      return `\\underset{\\frown}{${body}}`;
    case 32:
      return `\\underset{\\smile}{${body}}`;
    default:
      throw new MtefError(`Dấu lạ: ${mark}`);
  }
}

function charLatex({ face, code, marks }: Extract<Node, { type: "char" }>): string {
  const isPrivate = code >= 0xe000 && code <= 0xf8ff;
  if (code < 0x20 || (isPrivate && PRIVATE[code] === undefined)) throw new MtefError(`Ký tự lạ: ${code.toString(16)}`);
  const body = isPrivate ? PRIVATE[code]! : symbols(String.fromCharCode(code), face === VECTOR ? "bold" : "italic");
  return marks.reduce(withMark, body);
}

type Fences = readonly (readonly [string, string])[];
const FENCES: Fences = [
  ["⟨", "⟩"], ["(", ")"], ["{", "}"], ["[", "]"], ["|", "|"], ["‖", "‖"], ["⌊", "⌋"], ["⌈", "⌉"], ["[", "]"],
];
const INTERVAL = ["(", ")", "[", "]"];
const OPERATORS: Record<number, string> = { 16: "∑", 17: "∏", 18: "∐", 19: "⋃", 20: "⋂" };

function arrow(variation: number, top: string, bottom: string): string {
  const [first, second] = [(variation & 0x10) !== 0, (variation & 0x20) !== 0];
  const name =
    variation & 2 ? "xrightleftharpoons" : variation & 1 ? "xtofrom" : first && second ? "xleftrightarrow" : first ? "xleftarrow" : "xrightarrow";
  return `\\${name}${bottom === "" ? "" : `[${bottom}]`}{${top}}`;
}

function template({ selector, variation, items }: Extract<Node, { type: "template" }>): string {
  const slots = items.filter((n) => n.type !== "char").map(latex);
  const slot = (i: number) => slots[i] ?? "";
  const has = (bit: number) => (variation & bit) !== 0;
  const main = slot(0);
  if (selector <= 8) {
    const [left, right] = FENCES[selector]!;
    return fence(has(1) ? left : "", has(2) ? right : "", main);
  }
  switch (selector) {
    case 9:
      return fence(INTERVAL[variation & 3]!, INTERVAL[(variation >> 4) & 3]!, main);
    case 10:
      return `\\sqrt${slot(1) === "" ? "" : `[${slot(1)}]`}{${main}}`;
    case 11:
      return has(2) ? `{${main}}/{${slot(1)}}` : `\\${has(1) ? "tfrac" : "frac"}{${main}}{${slot(1)}}`;
    case 12:
      return has(1) ? `\\underline{\\underline{${main}}}` : `\\underline{${main}}`;
    case 13:
      return has(1) ? `\\overline{\\overline{${main}}}` : accent("bar", main);
    case 14:
      return arrow(variation, main, slot(1));
    case 15: {
      const signs = ["∫", "∫", "∬", "∭"];
      const sign = has(0x0c) && (variation & 3) === 1 ? "∮" : signs[variation & 3]!;
      return bigOperator(sign, has(0x40), slot(1), slot(2), main);
    }
    case 16:
    case 17:
    case 18:
    case 19:
    case 20:
      return bigOperator(OPERATORS[selector]!, has(0x40), slot(1), slot(2), main);
    case 21:
    case 22: {
      const holder = items.filter((n) => n.type !== "char")[3];
      const sign = [...items, ...(holder?.type === "line" ? holder.items : [])].find((n) => n.type === "char");
      if (!sign) throw new MtefError("Thiếu ký hiệu toán tử.");
      return bigOperator(String.fromCharCode(sign.code), has(0x40), slot(1), slot(2), main);
    }
    case 23:
      return limits(main, slot(1), slot(2));
    case 24:
    case 25: {
      const [over, under] = selector === 24 ? ["overbrace", "underbrace"] : ["overbracket", "underbracket"];
      const label = slot(1) === "" ? "" : `${has(1) ? "^" : "_"}{${slot(1)}}`;
      return `\\${has(1) ? over : under}{${main}}${label}`;
    }
    case 26: {
      const division = `\\overline{\\left)${main}\\right.}`;
      return slot(1) === "" ? division : `\\overset{${slot(1)}}{${division}}`;
    }
    case 30: {
      const parts = [has(1) ? `\\left\\langle{}${main}\\right|` : "", has(2) ? `\\left|${slot(has(1) ? 1 : 0)}\\right\\rangle` : ""];
      return join(parts);
    }
    case 31: {
      const direction = has(1) && has(2) ? "leftrightarrow" : has(1) ? "leftarrow" : "rightarrow";
      if (has(4)) return `\\under${direction}{${main}}`;
      if (has(8)) return `\\over${has(1) ? "left" : "right"}harpoon{${main}}`;
      return direction === "rightarrow" ? accent("arrow", main) : `\\over${direction}{${main}}`;
    }
    case 32:
      return accent("tilde", main);
    case 33:
      return accent("hat", main);
    case 34:
      return arc(main);
    case 35:
      return `\\overbracket{${main}}`;
    case 36:
      return `\\${has(1) ? "cancel" : has(2) && has(4) ? "xcancel" : has(4) ? "bcancel" : "cancel"}{${main}}`;
    case 37: {
      if ((variation & 0x1e) === 0x1e) return `\\boxed{${main}}`;
      const sides = fence(has(2) ? "|" : "", has(4) ? "|" : "", main);
      const body = has(2) || has(4) ? sides : main;
      const topped = has(8) ? `\\overline{${body}}` : body;
      return has(0x10) ? `\\underline{${topped}}` : topped;
    }
    default:
      throw new MtefError(`Mẫu lạ: ${selector}`);
  }
}

// Chỉ số của MathType là một mẫu đứng sau ký tự mang nó, đúng như cách viết của LaTeX.
function script(node: Extract<Node, { type: "template" }>): { sub: string; sup: string } {
  const slots = node.items.filter((n) => n.type !== "char").map(latex);
  if (node.selector === 27) return { sub: slots[0] ?? "", sup: "" };
  if (node.selector === 28) return { sub: "", sup: slots.at(-1) ?? "" };
  return { sub: slots[0] ?? "", sup: slots[1] ?? "" };
}

function line(items: readonly Node[]): string {
  const parts: string[] = [];
  // Chỉ số vừa ghi ngay trước, để không viết hai số mũ liền nhau vào một ký tự.
  let last = { sub: false, sup: false };
  for (let i = 0; i < items.length; ) {
    const node = items[i]!;
    if (node.type === "template" && node.selector >= 27 && node.selector <= 29) {
      const { sub, sup } = script(node);
      i++;
      if (sub === "" && sup === "") continue;
      const precedes = (node.variation & 1) !== 0;
      const clash = (last.sub && sub !== "") || (last.sup && sup !== "");
      const base = precedes || clash || parts.length === 0 ? "{}" : "";
      const raised = /'$/.test(parts.at(-1) ?? "") && sup !== "" ? "{}" : base;
      parts.push(raised + scripts("", sub, sup).slice(2));
      last = precedes ? { sub: false, sup: false } : { sub: last.sub || sub !== "", sup: last.sup || sup !== "" };
      continue;
    }
    last = { sub: false, sup: false };
    // Gộp các ký tự liền nhau của chữ thường và tên hàm.
    const isPlain = (n: Node | undefined, faces: readonly number[]) =>
      n?.type === "char" && faces.includes(n.face) && n.marks.length === 0 && (n.code < 0xe000 || n.code > 0xf8ff);
    const faces = isPlain(node, TEXT) ? TEXT : isPlain(node, [FUNCTION]) ? [FUNCTION] : null;
    if (!faces) {
      parts.push(latex(node));
      i++;
      continue;
    }
    let word = "";
    while (isPlain(items[i], faces)) word += String.fromCharCode((items[i++] as Extract<Node, { type: "char" }>).code);
    if (faces === TEXT) parts.push(text(word));
    else {
      for (const piece of word.match(/[A-Za-z]+|[^A-Za-z]+/g) ?? []) {
        parts.push(/^[A-Za-z]/.test(piece) ? functionName(piece) : symbols(piece));
      }
    }
  }
  return join(parts);
}

function latex(node: Node): string {
  switch (node.type) {
    case "char":
      return charLatex(node);
    case "line":
      return line(node.items);
    case "pile": {
      const lines = node.lines.map(latex);
      if (node.align !== 2 || lines.length === 1) return stacked(lines);
      return `\\begin{gathered}${lines.join("\\\\")}\\end{gathered}`;
    }
    case "matrix": {
      const cells = node.cells.map(latex);
      const rows: string[][] = [];
      for (let i = 0; i < cells.length; i += Math.max(1, node.columns)) rows.push(cells.slice(i, i + node.columns));
      return matrix(rows);
    }
    case "template":
      return template(node);
  }
}

// Trả về null khi đối tượng không phải công thức, hoặc có phần chưa đọc được. Không đoán,
// vì công thức sai mà không báo thì nguy hiểm hơn công thức thiếu có báo.
export function mathtypeToLatex(ole: Uint8Array): string | null {
  try {
    const content = find(read(ole, { type: "array" }), "Equation Native")?.content;
    if (!content) return null;
    const bytes = Uint8Array.from(content);
    const header = bytes[0]! | (bytes[1]! << 8);
    const result = line(new Reader(bytes.subarray(header)).list(true));
    return result === "" ? null : decimalCommas(result);
  } catch {
    return null;
  }
}
