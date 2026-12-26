import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import katex from "katex";
import { beforeAll, describe, expect, it } from "vitest";
import { cleanImages, getImage, imageIds, putImages } from "@/lib/exam/images";
import { parseExam, readDocx } from "@/lib/parser";
import { mathtypeToLatex } from "@/lib/parser/mathtype";
import { ommlToLatex } from "@/lib/parser/omml";
import { parseXml } from "@/lib/parser/xml";
import { parseRichText, printedWidth } from "@/lib/rich-text";

const bytes = (name: string) => new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));
const renders = (latex: string) => () => katex.renderToString(latex, { strict: "ignore" });

describe("công thức Word", () => {
  const r = (text: string, properties = "") => `<m:r><m:rPr>${properties}</m:rPr><m:t>${text}</m:t></m:r>`;
  const e = (content: string, tag = "e") => `<m:${tag}>${content}</m:${tag}>`;
  const PLAIN = '<m:sty m:val="p"/>';
  it.each([
    ["phân số", `<m:f>${e(r("a"), "num")}${e(r("b"), "den")}</m:f>`, "\\frac{a}{b}"],
    ["căn bậc ba", `<m:rad>${e(r("3"), "deg")}${e(r("x"))}</m:rad>`, "\\sqrt[3]{x}"],
    ["tên lệnh đứng trước chữ cái", r("αx≤B"), "\\alpha{}x\\le{}B"],
    ["số thập phân", r("0,5"), "0{,}5"],
    ["chữ tiếng Việt", r("nếu x > 0", "<m:nor/>"), "\\text{nếu~x~>~0}"],
    ["chất hóa học", `<m:sSub>${e(r("H", PLAIN))}${e(r("2", PLAIN), "sub")}</m:sSub>${r("O", PLAIN)}`, "\\mathrm{H}_{2}\\mathrm{O}"],
    ["hàm số", `<m:func>${e(r("sin", PLAIN), "fName")}${e(r("x"))}</m:func>`, "\\sin{}x"],
    [
      "giới hạn",
      `<m:func>${e(`<m:limLow>${e(r("lim", PLAIN))}${e(r("x→0"), "lim")}</m:limLow>`, "fName")}${e(r("y"))}</m:func>`,
      "\\lim\\limits_{x\\to0}y",
    ],
    [
      "tích phân",
      `<m:nary>${e(r("0"), "sub")}${e(r("1"), "sup")}${e(r("xdx"))}</m:nary>`,
      "\\int\\nolimits_{0}^{1}xdx",
    ],
    [
      "hệ phương trình",
      `<m:d><m:dPr><m:begChr m:val="{"/><m:endChr m:val=""/></m:dPr>${e(`<m:eqArr>${e(r("x&=1"))}${e(r("y&=2"))}</m:eqArr>`)}</m:d>`.replaceAll("&", "&amp;"),
      "\\left\\{\\begin{aligned}&x=1\\\\&y=2\\end{aligned}\\right.",
    ],
    ["véc tơ", `<m:acc><m:accPr><m:chr m:val="\u20D7"/></m:accPr>${e(r("AB"))}</m:acc>`, "\\overrightarrow{AB}"],
    ["đạo hàm", `<m:sSup>${e(r("f"))}${e(r("′"), "sup")}</m:sSup>`, "f^{\\prime}"],
  ])("%s", (_, xml, expected) => {
    const latex = ommlToLatex(parseXml(`<m:oMath xmlns:m="m">${xml}</m:oMath>`)!);
    expect(latex).toBe(expected);
    expect(latex).not.toMatch(/\s/);
    expect(renders(latex)).not.toThrow();
  });
});

// Các file .bin lấy từ bộ thử của thư viện mathtype_to_mathml, xem LICENSE.txt cùng thư mục.
describe("công thức MathType", () => {
  it.each([
    ["he-phuong-trinh", "\\left\\{\\begin{aligned}&2x+3y\\le120\\\\&x+4y\\le120\\\\&4x+y\\le150\\\\&x\\ge0,\\;y\\ge0\\end{aligned}\\right."],
    [
      "equation3-lim",
      "A=\\lim\\limits_{\\begin{gathered}n\\to\\infty\\\\\\Delta{}x_{k}\\to0\\end{gathered}}\\sum\\limits_{k=1}^{n}f(\\tilde{x}_{k})\\Delta{}x_{k}",
    ],
  ])("%s", (name, expected) => {
    expect(mathtypeToLatex(bytes(`mathtype/${name}.bin`))).toBe(expected);
  });

  it.each(["embellishments", "fences"])("KaTeX vẽ được mọi mẫu trong %s", (name) => {
    expect(renders(mathtypeToLatex(bytes(`mathtype/${name}.bin`))!)).not.toThrow();
  });

  it("có ký tự lạ hoặc file hỏng thì không đoán", () => {
    expect(mathtypeToLatex(bytes("mathtype/ky-tu-la.bin"))).toBeNull();
    expect(mathtypeToLatex(bytes("mathtype/fences.bin").slice(0, 1500))).toBeNull();
    expect(mathtypeToLatex(new Uint8Array())).toBeNull();
  });
});

describe("đề có hình và công thức", () => {
  const file = readDocx(bytes("de-hinh-cong-thuc.docx"));
  const { questions, exam_meta } = parseExam(file.text, { warnings: file.warnings }).exam;
  const imagesIn = (text: string) => parseRichText(text).filter((n) => typeof n !== "string" && n.tag === "image");

  it("đọc đủ câu, đáp án và không báo thiếu hình", () => {
    expect(questions.map((q) => q.options.find((o) => o.is_correct)?.label).join("")).toBe("CBBACB");
    expect(questions.every((q) => q.options.length === 4)).toBe(true);
    expect(questions.map((q) => q.has_formula)).toEqual([true, false, false, true, false, false]);
    expect(exam_meta.detected_warnings).toEqual([expect.stringContaining("Câu 5 có hình nằm dưới đáp án cuối")]);
  });

  it("hình nằm đúng câu và đúng đáp án", () => {
    expect(questions.map((q) => imagesIn(q.content).length)).toEqual([0, 1, 0, 0, 1, 1]);
    expect(questions[2]!.options.map((o) => imagesIn(o.content).length)).toEqual([1, 1, 1, 1]);
    expect(questions[4]!.options.some((o) => imagesIn(o.content).length > 0)).toBe(false);
  });

  it("giữ kích thước, phần cắt và góc xoay", () => {
    expect(file.images).toHaveLength(7);
    expect(new Set(file.images!.map((i) => i.id))).toEqual(new Set(imageIds(file.text)));
    expect(file.images!.at(-1)).toMatchObject({ width: 151, height: 113, turns: 1, crop: { left: 0.5 } });
  });
});

describe("bề ngang khi in", () => {
  it("tính theo hình và công thức chứ không theo độ dài của thẻ", () => {
    expect(printedWidth("[hình:0123456789abcdef:80x60]")).toBe(10);
    expect(printedWidth("[math]\\frac{1}{2}[/math]")).toBeLessThan(5);
    expect(printedWidth("a\nb")).toBe(Infinity);
  });
});

describe("kho hình", () => {
  const [used, unused] = ["0123456789abcdef", "fedcba9876543210"] as const;
  beforeAll(() => {
    const saved = JSON.stringify({ content: `[hình:${used}:10x10]` });
    Object.defineProperty(globalThis, "localStorage", { value: Object.assign(Object.create({ getItem: () => saved }), { de: saved }) });
  });

  it("chỉ dọn hình cũ không còn đề nào nhắc tới", async () => {
    const blob = new Blob(["x"], { type: "image/png" });
    expect(await putImages([{ id: used, blob }, { id: unused, blob }])).toBe(true);
    // Đọc lại từ IndexedDB như khi mở lại trang.
    const { vi } = await import("vitest");
    vi.resetModules();
    const reopened = await import("@/lib/exam/images");
    await cleanImages();
    expect(await reopened.getImage(unused)).not.toBeNull();
    vi.resetModules();
    const later = await import("@/lib/exam/images");
    await later.cleanImages(Date.now() + 2 * 24 * 60 * 60 * 1000);
    expect(await later.getImage(used)).not.toBeNull();
    expect(await later.getImage(unused)).toBeNull();
    expect(await getImage(unused)).not.toBeNull();
  });
});
