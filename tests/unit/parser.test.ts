import { describe, expect, it } from "vitest";
import { parseExam, type ParsedQuestion } from "@/lib/parser";
import { isFixedOption } from "@/lib/parser/fixed";

const parse = (text: string) => {
  const { exam, unassigned } = parseExam(text);
  return { questions: exam.questions, meta: exam.exam_meta, warnings: exam.exam_meta.detected_warnings, unassigned };
};
const correct = (q: ParsedQuestion) => q.options.filter((o) => o.is_correct).map((o) => o.label).join("");
const key = (text: string) => parse(text).questions.map((q) => correct(q) || "-").join("");
const contents = (q: ParsedQuestion) => q.options.map((o) => o.content);

const BODY = "A. go\nB. goes\nC. going\nD. gone";
const exam = (n: number, extra = "") =>
  Array.from({ length: n }, (_, i) => `Câu ${i + 1}: Hỏi ${i + 1}\n${BODY}`).join("\n") + extra;

it("mẫu cơ bản ra đúng JSON chuẩn", () => {
  const { exam } = parseExam(`Câu 1: She ___ to school every day.
A. go
*B. goes
C. going
D. gone
Lời giải: Chủ ngữ số ít nên dùng "goes".`);
  const option = (label: string, content: string, is_correct = false) => ({
    label,
    content,
    is_correct,
    is_fixed: false,
  });
  expect(exam).toEqual({
    exam_meta: { title: null, subject: null, duration_minutes: null, detected_warnings: [] },
    questions: [
      {
        order_index: 1,
        content: "She ___ to school every day.",
        question_type: "single_choice",
        difficulty: null,
        has_formula: false,
        explanation: 'Chủ ngữ số ít nên dùng "goes".',
        options: [option("A", "go"), option("B", "goes", true), option("C", "going"), option("D", "gone")],
        shuffle_options: true,
        warning: null,
      },
    ],
  });
});

describe("cách viết số câu và đáp án", () => {
  it.each(["Câu 1:", "Câu 1.", "1.", "1)", "Question 1:", "CÂU 1:", "Câu 1 (NB):", "Câu 1:".normalize("NFD")])(
    "%s",
    (label) => {
      const second = label.replace("1", "2");
      const { questions } = parse(`${label} Một\n${BODY}\n${second} Hai\n${BODY}`);
      expect(questions.map((q) => q.content)).toEqual(["Một", "Hai"]);
      expect(contents(questions[1]!)).toEqual(["go", "goes", "going", "gone"]);
    },
  );

  it.each([
    ["dấu )", "A) go\nB) goes\nC) going\nD) gone"],
    ["dấu :", "A: go\nB: goes\nC: going\nD: gone"],
    ["không cách", "A.go\nB.goes\nC.going\nD.gone"],
    ["một dòng", "A. go B. goes C. going D. gone"],
    ["một dòng, cách bằng tab", "A. go\tB. goes\tC. going\tD. gone"],
    ["hai dòng", "A. go   B. goes\r\nC. going   D. gone"],
  ])("%s", (_, options) => {
    const { questions, warnings } = parse(`Câu 1: She ___\n${options}\nĐáp án: B`);
    expect(contents(questions[0]!)).toEqual(["go", "goes", "going", "gone"]);
    expect(warnings).toEqual([]);
  });

  it("đáp án nằm cùng dòng với câu hỏi", () => {
    const [q] = parse("Câu 1: She ___ to school. A. go *B. goes C. going D. gone").questions;
    expect(q!.content).toBe("She ___ to school.");
    expect(contents(q!)).toEqual(["go", "goes", "going", "gone"]);
    expect(correct(q!)).toBe("B");
  });

  it("chữ cái có dấu chấm trong nội dung không bị tách thành đáp án", () => {
    const [q] = parse("Câu 1: Thiếu vitamin A. Bệnh gì?\nA. Viêm gan B. Mãn tính\nB. Khô mắt\nC. x\nD. y").questions;
    expect(q!.content).toBe("Thiếu vitamin A. Bệnh gì?");
    expect(contents(q!)).toEqual(["Viêm gan B. Mãn tính", "Khô mắt", "x", "y"]);
  });

  it("đáp án bị ngắt dòng ngay sau chữ cái", () => {
    const [q] = parse("Câu 1: Hỏi\nA. Huế B. Vinh C. Đà Nẵng D.\nCần Thơ").questions;
    expect(contents(q!)).toEqual(["Huế", "Vinh", "Đà Nẵng", "Cần Thơ"]);
    const [vitamin] = parse("Câu 1: Hỏi\nA. Vitamin B.\nB. Vitamin C.\nC. x\nD. Vitamin E.").questions;
    expect(contents(vitamin!)).toEqual(["Vitamin B.", "Vitamin C.", "x", "Vitamin E."]);
  });

  it("hội thoại A: B: trong câu hỏi không phải là đáp án", () => {
    const [q] = parse(`Câu 1: Choose the reply.\nA: How are you?\nB: ______\n${BODY}`).questions;
    expect(q!.content).toBe("Choose the reply.\nA: How are you?\nB: ______");
    expect(q!.options).toHaveLength(4);
  });

  it("nối lại dòng bị ngắt khi chép từ PDF", () => {
    const [q] = parse("Câu 1: Thủ đô của\nnước ta là\nA. thành phố\nHà Nội\nB. Huế\nC. Vinh\nD. thành phố\nđáng sống\nTrang 1/4").questions;
    expect(q!.content).toBe("Thủ đô của nước ta là");
    expect(contents(q!)).toEqual(["thành phố\nHà Nội", "Huế", "Vinh", "thành phố đáng sống"]);
  });

  it("ý đánh số trong câu hỏi và lời giải không thành câu mới", () => {
    const list = "1. ý một\n2. ý hai\n3. ý ba";
    for (const [first, second] of [["1.", "2."], ["Câu 1:", "Câu 2:"]]) {
      const { questions } = parse(
        `${first} Cho các phát biểu:\n${list}\n${BODY}\nLời giải:\n${list}\n${second} Hai\n${BODY}`,
      );
      expect(questions.map((q) => q.content)).toEqual([`Cho các phát biểu:\n${list}`, "Hai"]);
      expect(questions[0]!.explanation).toBe(list);
    }
  });
});

describe("đáp án đúng", () => {
  it.each([
    ["dấu sao", "A. x\nB. y\n*C. z\nD. t"],
    ["dòng đáp án", "A. x\nB. y\nC. z\nD. t\nĐáp án: C"],
    ["dòng đáp án kèm nội dung", "A. x\nB. y\nC. z\nD. t\nĐáp án: C. z"],
    ["dòng đáp án sau lời giải", "A. x\nB. y\nC. z\nD. t\nLời giải: vì thế\nĐáp án: C"],
    ["bảng cuối đề", "A. x\nB. y\nC. z\nD. t\nĐÁP ÁN\n1.C"],
    ["hai nguồn khớp nhau", "A. x\nB. y\n*C. z\nD. t\nĐáp án: C"],
  ])("%s", (_, body) => {
    const { questions, warnings } = parse(`Câu 1: Hỏi\n${body}`);
    expect(correct(questions[0]!)).toBe("C");
    expect(questions[0]!.options).toHaveLength(4);
    expect(warnings).toEqual([]);
  });

  it.each([
    "1.B 2.A 3.D",
    "BẢNG ĐÁP ÁN\n1.B 2.A 3.D",
    "Đáp án: 1.B 2.A 3.D",
    "1-B, 2-A, 3-D",
    "1B 2A 3D",
    "1.B\t2.A\n3.D",
    "Đáp án\n1. B\n2. A\n3. D",
    "Đáp án\nCâu 1: B\nCâu 2: A\nCâu 3: D",
  ])("bảng %j", (table) => {
    expect(key(exam(3, `\n${table}`))).toBe("BAD");
    expect(key(exam(3).replace(/Câu (\d):/g, "$1.") + `\n${table}`)).toBe("BAD");
  });

  it("phần chữ sau dòng đáp án là lời giải", () => {
    const [q] = parse(`Câu 1: Hỏi\n${BODY}\nĐáp án: B vì chủ ngữ số ít`).questions;
    expect(q!.explanation).toBe("vì chủ ngữ số ít");
    expect(correct(q!)).toBe("B");
  });
});

describe("đáp án để riêng", () => {
  const withKey = (answers: string, text = exam(3)) => parseExam(text, { answers }).exam;
  const letters = (answers: string, text?: string) =>
    withKey(answers, text).questions.map((q) => correct(q) || "-").join("");

  it.each([
    "1.B 2.A 3.D",
    "1. B\n2. A\n3. D",
    "ĐÁP ÁN ĐỀ SỐ 1\nCâu 1: B\nCâu 2: A\nCâu 3: D",
    "Câu 1 2 3\nĐáp án B A D",
    "Câu 1 2\nĐáp án B A\nCâu 3 4\nĐáp án D A",
    "Câu Đáp án Câu Đáp án\n1 B 3 D\n2 A",
    "Câu 1: B. goes\nCâu 2: A. go\nCâu 3: D. gone",
    "Câu 1: Vì chủ ngữ số ít.\nChọn B\nCâu 2: Theo SGK.\nChọn đáp án A.\nCâu 3: Đáp án: D",
    exam(3).replace("B. goes", "*B. goes").replace(/(Câu 2[^]*?)A\./, "$1*A.").replace(/D\. gone$/, "*D. gone"),
  ])("%j", (answers) => {
    expect(letters(answers)).toBe("BAD");
  });

  it("lấy lời giải từ file đáp án khi đề chưa có", () => {
    const { questions } = withKey("Câu 1: B\nLời giải: chủ ngữ số ít\nCâu 2: A");
    expect(questions.map((q) => q.explanation)).toEqual(["chủ ngữ số ít", null, null]);
  });

  it("không đoán khi file đáp án mâu thuẫn, thiếu câu, có nhiều mã đề hoặc không đọc được", () => {
    expect(letters("1.B 2.A", exam(3).replace("A. go", "*A. go"))).toBe("-A-");
    expect(letters("A dog\nCâu 1: A dog ran away")).toBe("---");
    const codes = withKey("Câu 101 102 103\n1 A B C\n2 B C D");
    expect(codes.questions.every((q) => correct(q) === "")).toBe(true);
    expect(codes.exam_meta.detected_warnings.join()).toContain("nhiều mã đề");
    expect(withKey("xin chào").exam_meta.detected_warnings.join()).toContain("Không đọc được đáp án nào");
  });
});

describe("thiếu hoặc sai", () => {
  it("đề không có đáp án vẫn đọc đủ câu, mỗi câu có cảnh báo", () => {
    const { questions, warnings } = parse(exam(40));
    expect(questions).toHaveLength(40);
    expect(questions.every((q) => q.options.length === 4 && correct(q) === "")).toBe(true);
    expect(questions.every((q) => q.warning === "Chưa xác định được đáp án đúng")).toBe(true);
    expect(warnings).toEqual(["Tất cả 40 câu chưa xác định được đáp án đúng"]);
  });

  it("chỉ báo những câu còn thiếu", () => {
    const { questions, warnings } = parse(exam(3, "\n1.B 3.D"));
    expect(questions.map((q) => q.warning)).toEqual([null, "Chưa xác định được đáp án đúng", null]);
    expect(warnings).toEqual(["Câu 2 chưa xác định được đáp án đúng"]);
  });

  it.each([
    ["hai nguồn mâu thuẫn", `Câu 1: x\n*${BODY}\nĐáp án: B`, "nhiều đáp án đúng khác nhau (A, B)"],
    ["đáp án không có trong câu", "Câu 1: x\nA. a\nB. b\nĐáp án: D", "Không xác định được đáp án D"],
    ["dòng đáp án để trống", `Câu 1: x\n${BODY}\nĐáp án: ...`, "Chưa xác định"],
    ["thiếu đáp án", "Câu 1: x\nA. a\nĐáp án: A", "ít hơn 2 đáp án"],
    ["đáp án trống", "Câu 1: x\nA. a\nB.\nC. c\nĐáp án: A", "đáp án bị trống"],
    ["nhảy chữ cái", "Câu 1: x\nA. a\nB. b\nD. d\nĐáp án: A", "không theo thứ tự (A, B, D)"],
    ["thiếu nội dung", `Câu 1:\n${BODY}\nĐáp án: A`, "Thiếu nội dung"],
    ["câu đúng/sai", "Câu 1: x\na) một\nb) hai\nc) ba\nd) bốn", "câu đúng/sai"],
  ])("%s", (_, text, message) => {
    const [q] = parse(text).questions;
    expect(q!.warning).toContain(message);
  });

  it("báo khi số câu bị nhảy, bị lặp hoặc bảng đáp án thừa câu", () => {
    expect(parse(exam(3).replace("Câu 2:", "Cau 2:")).warnings.join()).toContain("nhảy từ 1 sang 3");
    expect(parse(exam(1, "\n1.B 9.A")).warnings.join()).toContain("Bảng đáp án có câu 9");
    const repeated = parse(`${exam(1)}\n${exam(1)}\n1.B 2.A`);
    expect(repeated.questions.map(correct)).toEqual(["", ""]);
    expect(repeated.warnings.join()).toContain("Số câu bị lặp");
  });

  it("đoạn văn giữa hai câu không dính vào đáp án D và được gắn với câu 2, 3", () => {
    const passage = "Read the following passage and answer questions 2 to 3.\nHanoi is the capital.";
    const text = exam(3, "\n1.A 2.A 3.A").replace("Câu 2:", `PHẦN II. ĐỌC HIỂU\n${passage}\nCâu 2:`);
    const { questions, warnings, unassigned } = parse(text);
    expect(contents(questions[0]!)).toEqual(["go", "goes", "going", "gone"]);
    expect(parseExam(text).passages).toEqual([{ line: 7, text: passage, from: 1, to: 2, numbers: [2, 3] }]);
    expect(unassigned).toEqual([{ line: 6, text: "PHẦN II. ĐỌC HIỂU" }]);
    expect(warnings).toEqual([]);
  });

  it("đoạn không ghi số câu thì gắn tới đoạn kế tiếp và nhắc kiểm tra", () => {
    const text = exam(4, "\n1.A 2.A 3.A 4.A")
      .replace("Câu 1:", "Môn: Anh\nRead the passage below.\nCâu 1:")
      .replace("Câu 3:", "Đoạn trích dưới đây dành cho câu 3 và câu 4.\nCâu 3:");
    const { passages, unassigned, exam: parsed } = parseExam(text);
    expect(passages.map((p) => [p.from, p.to])).toEqual([[0, 1], [2, 3]]);
    expect(unassigned).toEqual([]);
    expect(parsed.exam_meta.detected_warnings).toHaveLength(1);
    expect(parsed.exam_meta.detected_warnings[0]).toContain("tạm in kèm câu 1 đến 2");
  });

  it("dòng tên đề, môn, thời gian và ô họ tên không bị báo là chữ thừa", () => {
    const { unassigned, meta } = parse(
      `TRƯỜNG THPT A\nĐỀ KIỂM TRA\nMôn: Sử\nThời gian: 15 phút\nHọ và tên: ......\n${exam(1)}`,
    );
    expect(meta).toMatchObject({ title: "ĐỀ KIỂM TRA", subject: "Sử", duration_minutes: 15 });
    expect(unassigned.map((u) => u.text)).toEqual(["TRƯỜNG THPT A"]);
  });

  it("phần tự luận đánh số lại từ 1 không làm hỏng bảng đáp án", () => {
    const { questions, unassigned } = parse(
      `${exam(2)}\nB. PHẦN TỰ LUẬN\nCâu 1: Trình bày\n--- HẾT ---\nĐÁP ÁN\n1.B 2.A`,
    );
    expect(questions.map(correct)).toEqual(["B", "A", ""]);
    expect(questions[2]).toMatchObject({ content: "Trình bày", warning: "Có ít hơn 2 đáp án" });
    expect(unassigned.map((u) => u.text)).toEqual(["B. PHẦN TỰ LUẬN", "--- HẾT ---"]);
  });

  it.each(["", "   \n\n", "Xin chào"])("không có câu hỏi: %j", (text) => {
    expect(parse(text).questions).toEqual([]);
    expect(parse(text).warnings.join()).toContain("Không tìm thấy câu hỏi nào");
  });
});

it("đọc tiêu đề, môn, thời gian, mức độ và công thức", () => {
  const { meta, questions } = parse(
    `SỞ GD&ĐT HÀ NỘI\nĐỀ KIỂM TRA GIỮA KỲ I\nMôn: Tiếng Anh - Lớp 10\nThời gian làm bài: 45 phút\nCâu 1 [VDC]: Tính $x^2$\n${BODY}`,
  );
  expect(meta).toMatchObject({ title: "ĐỀ KIỂM TRA GIỮA KỲ I", subject: "Tiếng Anh", duration_minutes: 45 });
  expect(questions[0]).toMatchObject({ content: "Tính $x^2$", difficulty: "van_dung_cao", has_formula: true });
});

it.each([
  ["Cả A và B đều đúng", true],
  ["A và B đúng", true],
  ["A, B và C", true],
  ["Chỉ A đúng", true],
  ["Tất cả các đáp án trên", true],
  ["Tất cả đều đúng", true],
  ["Cả ba ý trên đều sai", true],
  ["Các câu trên đều đúng", true],
  ["Không có đáp án nào đúng", true],
  ["All of the above are correct.", true],
  ["None of the above", true],
  ["Both A and B", true],
  ["Cả nước tham gia kháng chiến", false],
  ["Tất cả các nước châu Á", false],
  ["Cả hai bên đều rút quân", false],
  ["Các điều kiện tự nhiên", false],
  ["A dog and a cat", false],
  ["All of them went home", false],
  ["Both a cat and a dog", false],
])("đáp án cố định: %s", (content, expected) => {
  expect(isFixedOption(content)).toBe(expected);
});
