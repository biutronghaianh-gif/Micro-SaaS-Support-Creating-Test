import { describe, expect, it } from "vitest";
import {
  createVariants,
  type ExamSnapshot,
  sharedAnswers,
  shuffleExam,
  type SnapshotQuestion,
} from "@/lib/shuffle";
import { movableSegments, referencedPositions } from "@/lib/shuffle/options";
import { createRandom, shuffled } from "@/lib/shuffle/random";

const ALL = { shuffleQuestions: true, shuffleOptions: true };

const options = (contents: string[], correct = 0, fixed: number[] = []) =>
  contents.map((content, position) => ({
    position,
    content,
    isCorrect: position === correct,
    isFixed: fixed.includes(position),
  }));

const question = (n: number, extra: Partial<SnapshotQuestion> = {}): SnapshotQuestion => ({
  id: `q${n}`,
  groupId: null,
  orderIndex: n,
  content: `Câu ${n}`,
  questionType: "single_choice",
  shuffleOptions: true,
  options: options(["w", "x", "y", "z"], n % 4),
  ...extra,
});

const exam = (n: number): ExamSnapshot => ({
  groups: [],
  questions: Array.from({ length: n }, (_, i) => question(i + 1)),
});

const seeds = Array.from({ length: 200 }, (_, i) => `s${i}`);
const ids = (e: ExamSnapshot, seed: string, settings = ALL) =>
  shuffleExam(e, settings, seed).layout.map((l) => l.questionId);

describe("số ngẫu nhiên", () => {
  it("24 hoán vị của 4 đáp án ra đều nhau", () => {
    const counts = new Map<string, number>();
    const random = createRandom("chi-square");
    for (let i = 0; i < 24_000; i++) {
      const key = shuffled([0, 1, 2, 3], random).join("");
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(24);
    const chi2 = [...counts.values()].reduce((sum, c) => sum + (c - 1000) ** 2 / 1000, 0);
    expect(chi2).toBeLessThan(49.7); // 23 bậc tự do, p = 0.001
  });
});

describe("tái lập mã đề", () => {
  // Nếu test này hỏng thì mã đề đã phát không in lại được: tăng ALGO_VERSION, đừng chỉ sửa số.
  it("phiên bản 1 luôn cho ra đúng kết quả này", () => {
    const { layout, answerKey } = shuffleExam(exam(5), ALL, "golden");
    expect(layout.map((l) => `${l.questionId}:${l.options.join("")}`)).toEqual([
      "q2:0213",
      "q4:1023",
      "q1:0231",
      "q5:1203",
      "q3:2031",
    ]);
    expect(Object.values(answerKey).join("")).toBe("BBDAC");
  });

  it("seed của từng mã đề đủ để tạo lại mã đó, kể cả khi dữ liệu trả về lộn thứ tự", () => {
    const e = exam(20);
    const reordered: ExamSnapshot = JSON.parse(JSON.stringify(e));
    reordered.questions.reverse().forEach((q) => q.options.reverse());
    for (const { code, ...variant } of createVariants(e, ALL, ["101", "102", "103"], "batch")) {
      expect(shuffleExam(reordered, ALL, variant.seed), code).toEqual(variant);
    }
  });
});

describe("trộn câu hỏi", () => {
  it("giữ đủ câu và bảng đáp án trỏ đúng đáp án đúng", () => {
    const e = exam(30);
    for (const seed of seeds) {
      const { layout, answerKey } = shuffleExam(e, ALL, seed);
      expect(layout.map((l) => l.questionId).sort()).toEqual(e.questions.map((q) => q.id).sort());
      layout.forEach((l, i) => {
        const q = e.questions.find((x) => x.id === l.questionId)!;
        expect([...l.options].sort()).toEqual([0, 1, 2, 3]);
        const printed = l.options[answerKey[i + 1]!.charCodeAt(0) - 65]!;
        expect(q.options[printed]!.isCorrect).toBe(true);
      });
    }
  });

  it("câu chung đoạn văn luôn đi liền nhau, chỉ đổi chỗ khi nhóm cho phép", () => {
    const e = exam(8);
    e.groups = [
      { id: "free", passage: "", shuffleQuestions: true },
      { id: "locked", passage: "", shuffleQuestions: false },
    ];
    for (const i of [1, 2, 3]) e.questions[i]!.groupId = "free";
    for (const i of [5, 6]) e.questions[i]!.groupId = "locked";
    const freeOrders = new Set<string>();
    for (const seed of seeds) {
      const order = ids(e, seed);
      const at = Math.min(...["q2", "q3", "q4"].map((q) => order.indexOf(q)));
      const free = order.slice(at, at + 3);
      expect([...free].sort()).toEqual(["q2", "q3", "q4"]);
      freeOrders.add(free.join());
      expect(order.indexOf("q7")).toBe(order.indexOf("q6") + 1);
    }
    expect(freeOrders.size).toBe(6);
  });

  it("tôn trọng hai công tắc trộn câu và đảo đáp án", () => {
    const e = exam(10);
    const original = e.questions.map((q) => q.id);
    expect(ids(e, "s", { shuffleQuestions: false, shuffleOptions: true })).toEqual(original);
    const { layout } = shuffleExam(e, { shuffleQuestions: true, shuffleOptions: false }, "s");
    expect(layout.every((l) => l.options.join() === "0,1,2,3")).toBe(true);
    e.questions[0]!.shuffleOptions = false;
    for (const seed of seeds) {
      const q1 = shuffleExam(e, ALL, seed).layout.find((l) => l.questionId === "q1");
      expect(q1!.options).toEqual([0, 1, 2, 3]);
    }
  });
});

describe("đáp án cố định", () => {
  it.each([
    ["Cả A và B đều đúng", [0, 1]],
    ["A, B và C", [0, 1, 2]],
    ["Both A and C are correct", [0, 2]],
    ["Cả A và B đều đúng".normalize("NFD"), [0, 1]],
    ["Chỉ B đúng", [1]],
    ["Đáp án A sai", [0]],
    ["Tất cả các đáp án trên", []],
    ["A dog and a cat", []],
    ["cả a và b", []],
    ["Việt Nam và Ấn Độ", []],
  ])("%s", (content, expected) => {
    expect(referencedPositions(content)).toEqual(expected);
  });

  it.each([
    ["không có gì cố định", options(["w", "x", "y", "z"]), [[0, 1, 2, 3]]],
    ["tất cả đáp án trên ở D", options(["w", "x", "y", "Tất cả"], 0, [3]), [[0, 1, 2]]],
    ["hai câu trên ở C", options(["w", "x", "Cả hai câu trên", "z"], 0, [2]), [[0, 1]]],
    ["nhắc A và B", options(["w", "x", "y", "Cả A và B"], 0, [3]), []],
    ["nhắc A, chưa gắn cờ", options(["w", "x", "y", "Chỉ A đúng"]), [[1, 2]]],
  ])("%s", (_, opts, expected) => {
    expect(movableSegments(opts)).toEqual(expected);
  });
});

describe("tạo nhiều mã đề", () => {
  const codes = (n: number) => Array.from({ length: n }, (_, i) => String(101 + i));

  it("ít trùng đáp án hơn trộn ngẫu nhiên thuần", () => {
    const e = exam(40);
    const worst = (vs: Parameters<typeof sharedAnswers>[0][]) =>
      Math.max(...vs.flatMap((a, i) => vs.slice(i + 1).map((b) => sharedAnswers(a, b))));
    let chosen = 0;
    let plain = 0;
    for (let i = 0; i < 30; i++) {
      chosen += worst(createVariants(e, ALL, codes(4), `b${i}`)) / 30;
      plain += worst(codes(4).map((c) => shuffleExam(e, ALL, `b${i}:${c}:0`))) / 30;
    }
    expect(chosen).toBeLessThan(plain - 3);
  });

  it("dùng hết mọi cách trộn của đề nhỏ mà không trùng, quá số đó thì báo lỗi", () => {
    const layouts = createVariants(exam(1), ALL, codes(24), "b").map((v) => v.layout[0]!.options);
    expect(new Set(layouts.map(String)).size).toBe(24);
    expect(() => createVariants(exam(1), ALL, codes(25), "b")).toThrow("tối đa 24 mã");
  });

  it("từ chối mã đề trùng nhau", () => {
    expect(() => createVariants(exam(5), ALL, ["101", "101"], "b")).toThrow("bị trùng");
  });
});

describe("đề không hợp lệ", () => {
  it.each<[string, Partial<SnapshotQuestion>]>([
    ["đúng một đáp án đúng", { options: options(["w", "x"], 9) }],
    ["ít nhất 2 đáp án", { options: options(["w"]) }],
    ["chưa trộn được", { questionType: "short_answer", options: [] }],
    ["nhóm không tồn tại", { groupId: "none" }],
    ["không liên tục", { options: options(["w", "x", "y"]).filter((o) => o.position !== 1) }],
    ["trùng id", { id: "q1" }],
  ])("%s", (message, extra) => {
    const e = { groups: [], questions: [question(1), question(2, extra)] };
    expect(() => shuffleExam(e, ALL, "s")).toThrow(message);
  });

  it("đề rỗng", () => {
    expect(() => shuffleExam({ groups: [], questions: [] }, ALL, "s")).toThrow("chưa có câu hỏi");
  });
});
