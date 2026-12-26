import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { type FileText, parseExam, readDocx, readPdf } from "@/lib/parser";

// Các file trong fixtures được tạo bằng python-docx, LibreOffice và PyMuPDF, cùng một đề 4 câu.
const bytes = (name: string) =>
  new Uint8Array(readFileSync(new URL(`../fixtures/${name}`, import.meta.url)));
const read = async (name: string): Promise<FileText> =>
  name.endsWith(".pdf") ? readPdf(bytes(name)) : readDocx(bytes(name));

const summary = ({ text, warnings }: FileText, answers?: string) =>
  parseExam(text, { answers, warnings }).exam;
const key = (exam: ReturnType<typeof summary>) =>
  exam.questions
    .map((q) => q.options.filter((o) => o.is_correct).map((o) => o.label).join("") || "-")
    .join("");

describe("file đề thật", () => {
  it.each([
    "de-to-vang.docx",
    "de-danh-so-tu-dong.docx",
    "de-to-vang-hai-cot.pdf",
    "de-to-vang-ghi-chu.pdf",
  ])("đáp án tô vàng: %s", async (name) => {
    const exam = summary(await read(name));
    expect(key(exam)).toBe("BCAD");
    expect(exam.exam_meta).toEqual({
      title: "ĐỀ KIỂM TRA 15 PHÚT",
      subject: "Tổng hợp",
      duration_minutes: null,
      detected_warnings: [],
    });
    expect(exam.questions[1]!.content).toBe(
      "Chiến dịch Điện Biên Phủ kết thúc thắng lợi vào năm nào, sau năm mươi sáu ngày đêm chiến đấu?",
    );
    expect(exam.questions[2]!.options.map((o) => o.content)).toEqual([
      "Hà Nội",
      "Huế",
      "Đà Nẵng",
      "Cần Thơ",
    ]);
  });

  it.each(["dap-an-rieng.docx", "dap-an-rieng.pdf"])("ghép đề với %s", async (name) => {
    const exam = await read("de-khong-dap-an.pdf");
    expect(key(summary(exam))).toBe("----");
    expect(key(summary(exam, (await read(name)).text))).toBe("BCAD");
  });
});

describe("chi tiết file Word", () => {
  const docx = (body: string) =>
    readDocx(
      zipSync({
        "word/document.xml": strToU8(
          `<w:document xmlns:w="w" xmlns:m="m"><w:body>${body}</w:body></w:document>`,
        ),
      }),
    );
  const run = (text: string, properties = "") =>
    `<w:r><w:rPr>${properties}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
  const p = (...runs: string[]) => `<w:p>${runs.join("")}</w:p>`;
  const YELLOW = '<w:highlight w:val="yellow"/>';

  it.each([
    ["cả đáp án", [run("B. goes", YELLOW)], "*B. goes"],
    ["chỉ chữ cái", [run("B", YELLOW), run(". goes")], "*B. goes"],
    ["chỉ nội dung", [run("B. "), run("goes", YELLOW)], "*B. goes"],
    ["Google Docs", [run("B. goes", '<w:shd w:fill="ffff00"/>')], "*B. goes"],
    ["một từ khóa", [run("B. he "), run("goes", YELLOW), run(" to school")], "B. he goes to school"],
    ["nền trắng", [run("B. goes", '<w:shd w:fill="FFFFFF"/>')], "B. goes"],
    ["bỏ tô", [run("B. goes", '<w:highlight w:val="none"/>')], "B. goes"],
    ["đã có dấu *", [run("*B. goes", YELLOW)], "*B. goes"],
    ["cùng dòng", [run("A. go   "), run("B. goes", YELLOW), run("   C. going")], "A. go *B. goes C. going"],
    ["cùng dòng với câu hỏi", [run("Câu 1: She. A. go "), run("B. goes", YELLOW)], "Câu 1: She. A. go *B. goes"],
    ["không phải đáp án", [run("Chú ý", YELLOW)], "Chú ý"],
  ])("tô %s", (_, runs, expected) => {
    expect(docx(p(...runs)).text).toBe(expected);
  });

  it("báo số hình và công thức chưa đọc được", () => {
    const { text, warnings } = docx(p(run("Cho "), "<m:oMath/>", "<w:r><w:drawing/></w:r>"));
    expect(text).toBe("Cho [công thức][hình]");
    expect(warnings).toHaveLength(2);
  });

  it("bỏ chữ đã xóa ở chế độ theo dõi thay đổi", () => {
    expect(docx(p(run("Câu 1"), `<w:del>${run(" cũ")}</w:del>`, `<w:ins>${run(" mới")}</w:ins>`)).text).toBe(
      "Câu 1 mới",
    );
  });
});

describe("file không đọc được", () => {
  it("Word", () => {
    expect(() => readDocx(strToU8("abc"))).toThrow("Không mở được file");
    expect(() => readDocx(zipSync({ "a.txt": strToU8("a") }))).toThrow("không phải file Word");
    expect(() => readDocx(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0]))).toThrow(".doc cũ");
    expect(() => readDocx(zipSync({ "word/document.xml": strToU8("<a") }))).toThrow("bị hỏng");
  });

  it("PDF", async () => {
    await expect(readPdf(strToU8("abc"))).rejects.toThrow("Không mở được file");
    await expect(readPdf(bytes("scan.pdf"))).rejects.toThrow("bản scan");
  });
});
