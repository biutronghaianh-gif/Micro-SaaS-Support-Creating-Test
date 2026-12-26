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
          `<w:document xmlns:w="w" xmlns:m="m" xmlns:o="o"><w:body>${body}</w:body></w:document>`,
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

  const U = '<w:u w:val="single"/>';
  const SUP = '<w:vertAlign w:val="superscript"/>';
  const SUB = '<w:vertAlign w:val="subscript"/>';
  it.each([
    ["gạch chân một phần", [run("A. pl"), run("ay", U), run("ed")], "A. pl[u]ay[/u]ed"],
    ["số mũ, chỉ số dưới", [run("Câu 1: 2"), run("10", SUP), run(" và H"), run("2", SUB), run("O")], "Câu 1: 2[sup]10[/sup] và H[sub]2[/sub]O"],
    ["gạch chân cả số mũ", [run("Câu 1: x"), run("a", U), run("2", U + SUP), run(" y")], "Câu 1: x[u]a[sup]2[/sup][/u] y"],
    ["nhiều chữ, bỏ khoảng trắng hai đầu", [run("Câu 1: She"), run(" has been ", U), run("here")], "Câu 1: She [u]has been[/u] here"],
    ["cả đáp án thì bỏ, tránh lộ đáp án", [run("A. go "), run("B. goes", U), run(" C. going")], "A. go B. goes C. going"],
    ["chỉ nhãn câu", [run("Câu 1:", U), run(" She goes")], "Câu 1: She goes"],
    ["dòng đáp án", [run("Đáp án: "), run("B", U)], "Đáp án: B"],
    ["nhãn lời giải", [run("Lời giải", U), run(": vì 2"), run("3", SUP)], "Lời giải: vì 2[sup]3[/sup]"],
    ["ô trong bảng đáp án", [run("1."), run("B", U), run(" 2.A")], "1.B 2.A"],
    ["cùng với tô màu", [run("B. ", YELLOW), run("w"), run("a", U), run("tched")], "*B. w[u]a[/u]tched"],
    ["nhiều đáp án một dòng", [run("A. h"), run("a", U), run("t   B. c"), run("a", U), run("ke")], "A. h[u]a[/u]t B. c[u]a[/u]ke"],
    ["khoảng trắng gạch chân là chỗ trống", [run("Câu 1: She "), run("        ", U), run(" to school")], "Câu 1: She ______ to school"],
    ["tắt gạch chân", [run("a"), run("b", '<w:u w:val="none"/>')], "ab"],
  ])("định dạng: %s", (_, runs, expected) => {
    expect(docx(p(...runs)).text).toBe(expected);
  });

  const row = (...cells: string[]) =>
    `<w:tr>${cells.map((c) => `<w:tc>${c.split("\n").map((line) => p(run(line))).join("")}</w:tc>`).join("")}</w:tr>`;
  const table = (...rows: string[]) => `<w:tbl>${rows.join("")}</w:tbl>`;
  const parsed = (body: string) => {
    const { exam, chapters, unassigned } = parseExam(docx(body).text);
    return { exam, chapters, unassigned, warnings: exam.exam_meta.detected_warnings };
  };

  it("ngân hàng câu hỏi dạng bảng, mỗi hàng một câu", () => {
    const header = row("STT", "Mã", "Nội dung", "Đáp án", "Loại câu", "Cố định");
    const { exam, chapters, unassigned, warnings } = parsed(
      p(run("BỘ ĐỀ CÂU HỎI TRẮC NGHIỆM")) +
        p(run("Khoa chuyên môn: Cơ khí")) +
        p(run("Môn học: Vật liệu")) +
        table(
          header,
          row("1", "C1-1-001", "Kim loại nào nhẹ?\nA. Sắt\nB. Nhôm\nC. Chì\nD. Đồng", "B", "Dễ", ""),
          row("2", "C1-2-001", "Thép là gì?\nA. x\nB. y\nC. z\nD. t", "A", "TB", "D"),
        ) +
        // Bảng bị tách sang trang sau, không lặp lại tiêu đề.
        table(row("3", "C1-3-001", "Gang là gì?\nA. x\nB. y\nC. z\nD. t", "D", "Khó", "x")) +
        p(run("------ Hết ------")) +
        table(row("Trưởng khoa\n(Ký tên)", "Người biên soạn\n(Ký tên)")),
    );
    expect(warnings).toEqual([]);
    expect(exam.exam_meta).toMatchObject({ title: "BỘ ĐỀ CÂU HỎI TRẮC NGHIỆM", subject: "Vật liệu" });
    expect(key(exam)).toBe("BAD");
    expect(exam.questions.map((q) => q.content)).toEqual(["Kim loại nào nhẹ?", "Thép là gì?", "Gang là gì?"]);
    expect(exam.questions.map((q) => q.difficulty)).toEqual(["nhan_biet", "thong_hieu", "van_dung"]);
    expect(exam.questions.map((q) => q.options.map((o) => o.is_fixed).indexOf(true))).toEqual([-1, 3, -1]);
    expect(exam.questions.map((q) => q.shuffle_options)).toEqual([true, true, false]);
    expect(chapters).toEqual(["Chương 1", "Chương 1", "Chương 1"]);
    expect(unassigned.at(-1)!.text).toContain("Trưởng khoa");
  });

  it("chương lấy từ cột Chương hoặc hàng gộp ô", () => {
    const options = "\nA. x\nB. y\nC. z\nD. t";
    const byColumn = parsed(
      table(
        row("STT", "Chương", "Nội dung", "Đáp án"),
        row("1", "1", `Một?${options}`, "A"),
        row("2", "Hàm số", `Hai?${options}`, "B"),
        row("3", "", `Ba?${options}`, "B"),
      ),
    );
    expect(byColumn.chapters).toEqual(["Chương 1", "Hàm số", null]);
    const byRow = parsed(
      table(
        row("STT", "Nội dung", "Đáp án"),
        row("Chương 1: Hàm số"),
        row("1", `Một?${options}`, "A"),
        row("Chương 2: Mũ"),
        row("2", `Hai?${options}`, "B"),
      ),
    );
    expect(byRow.chapters).toEqual(["Chương 1: Hàm số", "Chương 2: Mũ"]);
    expect(byRow.warnings).toEqual([]);
    expect(key(byRow.exam)).toBe("AB");
  });

  it("ngân hàng có cột riêng cho từng đáp án", () => {
    const { exam, warnings } = parsed(
      table(
        row("Câu", "Câu hỏi", "A", "B", "C", "D", "Đáp án", "Giải thích"),
        row("1", "Kim loại nào nhẹ?", "Sắt", "Nhôm", "Chì", "Đồng", "B", "Khối lượng riêng nhỏ"),
        row("2", "Thép là gì?", "A. x", "B. y", "C. z", "D. t", "", ""),
      ),
    );
    expect(key(exam)).toBe("B-");
    expect(exam.questions[0]!.explanation).toBe("Khối lượng riêng nhỏ");
    expect(exam.questions[1]!.options.map((o) => o.content)).toEqual(["x", "y", "z", "t"]);
    expect(warnings).toEqual(["Câu 2 chưa xác định được đáp án đúng"]);
  });

  it("báo số hình và công thức chưa đọc được", () => {
    const { text, warnings } = docx(p(run("Cho "), '<w:r><w:object><o:OLEObject ProgID="Equation.3"/></w:object></w:r>', "<w:r><w:drawing/></w:r>"));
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
