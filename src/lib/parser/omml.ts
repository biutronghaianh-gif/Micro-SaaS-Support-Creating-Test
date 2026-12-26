import type { Element } from "@xmldom/xmldom";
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
  type Style,
  symbols,
  text,
} from "./latex";
import { attribute, child, children, elements } from "./xml";

// Công thức gõ bằng Equation của Word (OMML).

const value = (properties: Element | undefined, name: string) => attribute(child(properties, name), "m:val");
const isOn = (properties: Element | undefined, name: string) => {
  const element = child(properties, name);
  return element !== undefined && !["0", "off", "false"].includes(attribute(element, "m:val") ?? "");
};

function styleOf(properties: Element | undefined): Style {
  const script = value(properties, "m:scr");
  if (script === "double-struck") return "bbold";
  if (script === "script") return "script";
  if (script === "fraktur") return "fraktur";
  const style = value(properties, "m:sty");
  return style === "p" ? "upright" : style === "b" || style === "bi" ? "bold" : "italic";
}

function run(element: Element): string {
  const properties = child(element, "m:rPr");
  const content = elements(element)
    .filter((e) => e.nodeName === "m:t" || e.nodeName === "w:t")
    .map((e) => e.textContent ?? "")
    .join("");
  if (element.nodeName === "w:r" || isOn(properties, "m:nor")) return text(content);
  return symbols(content, styleOf(properties));
}

const ACCENTS: Record<string, (body: string) => string> = {
  "\u0302": (b) => accent("hat", b),
  "^": (b) => accent("hat", b),
  "\u0303": (b) => accent("tilde", b),
  "~": (b) => accent("tilde", b),
  "\u20D7": (b) => accent("arrow", b),
  "→": (b) => accent("arrow", b),
  "\u20D6": (b) => `\\overleftarrow{${b}}`,
  "\u20E1": (b) => `\\overleftrightarrow{${b}}`,
  "\u0304": (b) => accent("bar", b),
  "\u0305": (b) => accent("bar", b),
  "¯": (b) => accent("bar", b),
  "\u0307": (b) => `\\dot{${b}}`,
  "\u0308": (b) => `\\ddot{${b}}`,
  "\u20DB": (b) => `\\dddot{${b}}`,
  "\u0301": (b) => `\\acute{${b}}`,
  "\u0300": (b) => `\\grave{${b}}`,
  "\u0306": (b) => `\\breve{${b}}`,
  "\u030C": (b) => `\\check{${b}}`,
  "\u0311": arc,
  "⌒": arc,
  "⏜": arc,
};

const ARROWS: Record<string, string> = {
  "→": "\\xrightarrow",
  "←": "\\xleftarrow",
  "↔": "\\xleftrightarrow",
  "⇒": "\\xRightarrow",
  "⇐": "\\xLeftarrow",
  "⇔": "\\xLeftrightarrow",
  "⇌": "\\xrightleftharpoons",
};

function group(properties: Element | undefined, body: string): string {
  const symbol = value(properties, "m:chr") ?? "⏟";
  const isTop = value(properties, "m:pos") === "top";
  const arrow = ARROWS[symbol];
  // Mũi tên có chữ ở trên, như điều kiện phản ứng. Ký hiệu nằm trên thì chữ nằm dưới.
  if (arrow && !isTop) return `${arrow}{${body}}`;
  if (arrow && value(properties, "m:vertJc") === "bot") return `${arrow}[${body}]{}`;
  if (ACCENTS[symbol]) return ACCENTS[symbol](body);
  return `${isTop ? "\\overbrace" : "\\underbrace"}{${body}}`;
}

function convert(element: Element): string {
  const part = (name: string) => inner(child(element, name));
  const properties = child(element, `${element.nodeName}Pr`);
  switch (element.nodeName) {
    case "m:r":
    case "w:r":
      return run(element);
    case "m:f": {
      const [top, bottom] = [part("m:num"), part("m:den")];
      const type = value(properties, "m:type");
      if (type === "lin" || type === "skw") return `{${top}}/{${bottom}}`;
      return type === "noBar" ? `\\genfrac{}{}{0pt}{}{${top}}{${bottom}}` : `\\frac{${top}}{${bottom}}`;
    }
    case "m:rad": {
      const degree = isOn(properties, "m:degHide") ? "" : part("m:deg");
      return `\\sqrt${degree === "" ? "" : `[${degree}]`}{${part("m:e")}}`;
    }
    case "m:sSup":
    case "m:sSub":
    case "m:sSubSup":
      return scripts(part("m:e"), part("m:sub"), part("m:sup"));
    case "m:sPre":
      return join([scripts("", part("m:sub"), part("m:sup")), part("m:e")]);
    case "m:nary": {
      const symbol = value(properties, "m:chr") ?? "∫";
      const lower = isOn(properties, "m:subHide") ? "" : part("m:sub");
      const upper = isOn(properties, "m:supHide") ? "" : part("m:sup");
      return bigOperator(symbol, value(properties, "m:limLoc") === "undOvr", lower, upper, part("m:e"));
    }
    case "m:d": {
      const separator = value(properties, "m:sepChr") ?? "|";
      const body = join(children(element, "m:e").flatMap((e, i) => (i > 0 ? [symbols(separator), inner(e)] : [inner(e)])));
      return fence(value(properties, "m:begChr") ?? "(", value(properties, "m:endChr") ?? ")", body);
    }
    case "m:m":
      return matrix(children(element, "m:mr").map((row) => children(row, "m:e").map(inner)));
    case "m:eqArr":
      // Dấu & trong Word là chỗ căn hàng, không phải nội dung.
      return stacked(children(element, "m:e").map((e) => inner(e).replaceAll("\\&", "")));
    case "m:func": {
      const name = part("m:fName");
      const plain = /^(?:\\mathrm\{([A-Za-z]+)\}|([A-Za-z]{2,}))$/.exec(name);
      return join([plain ? functionName(plain[1] ?? plain[2]!) : name, part("m:e")]);
    }
    case "m:limLow":
    case "m:limUpp": {
      const [base, limit] = [part("m:e"), part("m:lim")];
      return element.nodeName === "m:limLow" ? limits(base, limit, "") : limits(base, "", limit);
    }
    case "m:acc":
      return (ACCENTS[value(properties, "m:chr") ?? "\u0302"] ?? ((b: string) => b))(part("m:e"));
    case "m:bar":
      return value(properties, "m:pos") === "top" ? accent("bar", part("m:e")) : `\\underline{${part("m:e")}}`;
    case "m:groupChr":
      return group(properties, part("m:e"));
    case "m:borderBox":
      return `\\boxed{${part("m:e")}}`;
    case "m:phant":
      return attribute(child(properties, "m:show"), "m:val") === "0" ? `\\phantom{${part("m:e")}}` : part("m:e");
    case "w:del":
      return "";
    default:
      return element.nodeName.endsWith("Pr") ? "" : inner(element);
  }
}

const inner = (element: Element | undefined): string => join(elements(element).map(convert));

// Nhận m:oMath hoặc m:oMathPara. Trả về chuỗi rỗng khi công thức trống.
export function ommlToLatex(element: Element): string {
  const equations = element.nodeName === "m:oMathPara" ? children(element, "m:oMath") : [element];
  const lines = equations.map(inner).filter((line) => line !== "");
  return lines.length === 0 ? "" : decimalCommas(stacked(lines));
}
