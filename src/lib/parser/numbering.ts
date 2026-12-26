import type { Element } from "@xmldom/xmldom";
import { attribute, child, children } from "./xml";

// Word không lưu chữ "Câu 1:" hay "A." khi người soạn dùng đánh số tự động.
// Phần này đếm lại để có đúng nhãn mà giáo viên nhìn thấy.

interface Level {
  format: string;
  text: string;
  start: number;
}

interface Numbering {
  abstractId: string;
  levels: Map<number, Level>;
  // Mức có startOverride thì đếm lại từ đầu ở lần đầu gặp danh sách này.
  overrides: Map<number, number>;
}

interface NumberingRef {
  id: string | null;
  level: number | null;
}

const roman = (n: number): string => {
  const table: [number, string][] = [
    [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
  ];
  let result = "";
  for (const [value, symbol] of table) {
    while (n >= value) {
      result += symbol;
      n -= value;
    }
  }
  return result;
};

function format(n: number, style: string): string {
  // Sau Z, Word lặp lại chữ cái: AA, BB, ...
  const letter = String.fromCharCode(65 + ((n - 1) % 26)).repeat(Math.ceil(n / 26));
  switch (style) {
    case "upperLetter": return letter;
    case "lowerLetter": return letter.toLowerCase();
    case "upperRoman": return roman(n);
    case "lowerRoman": return roman(n).toLowerCase();
    case "none": return "";
    case "decimalZero": return String(n).padStart(2, "0");
    default: return String(n);
  }
}

function readRef(properties: Element | undefined): NumberingRef {
  const ref = child(properties, "w:numPr");
  const level = attribute(child(ref, "w:ilvl"), "w:val");
  return { id: attribute(child(ref, "w:numId"), "w:val"), level: level === null ? null : Number(level) };
}

function readLevel(element: Element): [number, Level] {
  return [
    Number(attribute(element, "w:ilvl")),
    {
      format: attribute(child(element, "w:numFmt"), "w:val") ?? "decimal",
      text: attribute(child(element, "w:lvlText"), "w:val") ?? "",
      start: Number(attribute(child(element, "w:start"), "w:val") ?? 1),
    },
  ];
}

// Trả về hàm lấy nhãn đánh số của từng đoạn. Phải gọi theo đúng thứ tự trong văn bản.
export function createNumbering(
  numberingXml: Element | undefined,
  stylesXml: Element | undefined,
): (paragraphProperties: Element | undefined) => string {
  const abstracts = new Map(
    children(numberingXml, "w:abstractNum").map((a) => [
      attribute(a, "w:abstractNumId"),
      new Map(children(a, "w:lvl").map(readLevel)),
    ]),
  );
  const numberings = new Map<string, Numbering>();
  for (const num of children(numberingXml, "w:num")) {
    const abstractId = attribute(child(num, "w:abstractNumId"), "w:val") ?? "";
    const levels = new Map(abstracts.get(abstractId));
    const overrides = new Map<number, number>();
    for (const override of children(num, "w:lvlOverride")) {
      const level = child(override, "w:lvl");
      if (level) levels.set(...readLevel(level));
      const start = attribute(child(override, "w:startOverride"), "w:val");
      if (start !== null) overrides.set(Number(attribute(override, "w:ilvl")), Number(start));
    }
    numberings.set(attribute(num, "w:numId") ?? "", { abstractId, levels, overrides });
  }

  const styles = new Map(
    children(stylesXml, "w:style").map((s) => [
      attribute(s, "w:styleId"),
      { ref: readRef(child(s, "w:pPr")), basedOn: attribute(child(s, "w:basedOn"), "w:val") },
    ]),
  );
  const resolve = (properties: Element | undefined): NumberingRef => {
    const ref = readRef(properties);
    let style = attribute(child(properties, "w:pStyle"), "w:val");
    for (let depth = 0; style !== null && depth < 10 && ref.id === null; depth++) {
      const found = styles.get(style);
      ref.id = found?.ref.id ?? null;
      ref.level ??= found?.ref.level ?? null;
      style = found?.basedOn ?? null;
    }
    return ref;
  };

  // Các danh sách cùng abstractNum đếm chung, đúng như Word.
  const counters = new Map<string, Map<number, number>>();
  const seen = new Set<string>();

  return (properties) => {
    const ref = resolve(properties);
    const numbering = ref.id === null ? undefined : numberings.get(ref.id);
    const depth = ref.level ?? 0;
    const level = numbering?.levels.get(depth);
    if (!numbering || !level) return "";

    const counts = counters.get(numbering.abstractId) ?? new Map<number, number>();
    counters.set(numbering.abstractId, counts);
    if (!seen.has(ref.id!)) {
      seen.add(ref.id!);
      for (const [l, start] of numbering.overrides) counts.set(l, start - 1);
    }
    counts.set(depth, (counts.get(depth) ?? level.start - 1) + 1);
    for (const l of [...counts.keys()]) if (l > depth) counts.delete(l);
    if (level.format === "bullet") return "";

    return level.text.replace(/%(\d)/g, (_, digit: string) => {
      const l = Number(digit) - 1;
      const other = numbering.levels.get(l);
      return format(counts.get(l) ?? other?.start ?? 1, other?.format ?? "decimal");
    });
  };
}
