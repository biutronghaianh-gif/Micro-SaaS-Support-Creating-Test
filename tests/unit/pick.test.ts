import { describe, expect, it } from "vitest";
import { reducer, type Workspace } from "@/hooks/use-workspace";
import { DEFAULT_CONFIG, printedQuestions } from "@/lib/exam/batch";
import { chosenQuestions, draftFromParsed, drawCount, drawQuestions, toSnapshot } from "@/lib/exam/draft";
import { parseExam } from "@/lib/parser";
import { type BankQuestion, chaptersOf, countCells, type PlanCell, pickQuestions, planFor, spread } from "@/lib/pick";

const LEVELS = ["nhan_biet", "thong_hieu", "van_dung"];
const PER_LEVEL = [15, 20, 15];

// Ngân hàng 200 câu: 4 chương, mỗi chương 15 Dễ, 20 TB, 15 Khó.
const bank: BankQuestion[] = [1, 2, 3, 4]
  .flatMap((c) => LEVELS.flatMap((difficulty, l) => Array.from({ length: PER_LEVEL[l]! }, () => ({ chapter: `Chương ${c}`, difficulty }))))
  .map((q, i) => ({ ...q, id: `q${i + 1}`, groupId: null }));

const plan = (counts: number[], chapters = [1, 2, 3, 4]): PlanCell[] =>
  chapters.flatMap((c) => LEVELS.map((difficulty, i) => ({ chapter: `Chương ${c}`, difficulty, count: counts[i]! })));

const byId = new Map(bank.map((q) => [q.id, q]));

describe("pickQuestions", () => {
  it("rút 40 câu gồm 12 dễ, 16 trung bình, 12 khó, đúng số câu từng ô", () => {
    const ids = pickQuestions(bank, plan([3, 4, 3]), "TD-1");
    expect(new Set(ids).size).toBe(40);
    const counts = countCells(ids.map((id) => byId.get(id)!));
    expect([...counts.values()]).toEqual([3, 4, 3, 3, 4, 3, 3, 4, 3, 3, 4, 3]);
    expect(ids).toEqual(bank.map((q) => q.id).filter((id) => ids.includes(id)));
  });

  // Nếu test này hỏng thì đề cũ không rút lại được: tăng PICK_VERSION, đừng chỉ sửa số.
  it("phiên bản 1 luôn rút ra đúng các câu này", () => {
    expect(pickQuestions(bank, plan([1, 1, 0], [1, 2]), "golden")).toMatchInlineSnapshot(`
      [
        "q7",
        "q23",
        "q58",
        "q77",
      ]
    `);
    expect(pickQuestions(bank, plan([3, 4, 3]), "a")).not.toEqual(pickQuestions(bank, plan([3, 4, 3]), "b"));
  });

  it("mọi câu trong ô có cơ hội như nhau", () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 3000; i++) {
      for (const id of pickQuestions(bank, plan([3, 0, 0], [2]), `s${i}`)) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    expect(counts.size).toBe(15);
    const chi2 = [...counts.values()].reduce((sum, c) => sum + (c - 600) ** 2 / 600, 0);
    expect(chi2).toBeLessThan(36.1); // 14 bậc tự do, p = 0.001
  });

  it("câu chung đoạn văn được rút cả nhóm", () => {
    const grouped = bank.slice(0, 15).map((q, i) => ({ ...q, groupId: i < 5 ? "g1" : i < 8 ? "g2" : null }));
    const sizes = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const ids = pickQuestions(grouped, plan([9, 0, 0], [1]), `s${i}`);
      expect(ids).toHaveLength(9);
      const size = (g: string) => grouped.filter((q) => q.groupId === g && ids.includes(q.id)).length;
      expect([0, 5]).toContain(size("g1"));
      expect([0, 3]).toContain(size("g2"));
      sizes.add(`${size("g1")}${size("g2")}`);
    }
    expect(sizes.size).toBeGreaterThan(1);
  });

  it("báo lỗi khi thiếu câu, chưa nhập số câu, hoặc nhóm không vừa", () => {
    expect(() => pickQuestions(bank, plan([16, 0, 0], [1]), "s")).toThrow("không còn đủ câu");
    expect(() => pickQuestions(bank, plan([0, 0, 0]), "s")).toThrow("nhập số câu");
    const oneGroup = bank.slice(0, 5).map((q) => ({ ...q, groupId: "g1" }));
    expect(() => pickQuestions(oneGroup, plan([3, 0, 0], [1]), "s")).toThrow("đoạn văn");
  });
});

describe("spread", () => {
  const rows = (...available: number[]) => available.map((a) => ({ available: a, others: 0 }));
  it.each([
    ["chia hết", 12, rows(15, 15, 15, 15), [3, 3, 3, 3]],
    ["có phần lẻ", 10, rows(15, 15, 15, 15), [3, 3, 2, 2]],
    ["chương thiếu câu", 12, rows(1, 15, 0, 15), [1, 6, 0, 5]],
    ["quá số câu đang có", 99, rows(2, 3), [2, 3]],
    ["phần lẻ vào chương đang ít câu", 1, [{ available: 5, others: 3 }, { available: 5, others: 2 }], [0, 1]],
  ])("%s", (_, total, input, expected) => {
    expect(spread(total, input)).toEqual(expected);
  });
});

describe("planFor", () => {
  const totals = (cells: PlanCell[], by: "chapter" | "difficulty") => {
    const sums = new Map<string | null, number>();
    for (const c of cells) sums.set(c[by], (sums.get(c[by]) ?? 0) + c.count);
    return [...sums.values()];
  };

  it("chỉ có tổng số câu thì theo tỉ lệ ngân hàng, chia đều cho các chương", () => {
    expect(totals(planFor(bank, 40), "difficulty")).toEqual([12, 16, 12]);
    expect(totals(planFor(bank, 40), "chapter")).toEqual([10, 10, 10, 10]);
    expect(totals(planFor(bank, 10), "chapter").sort()).toEqual([2, 2, 3, 3]);
  });

  it("mọi tổng số câu đều lập được bảng rút được", () => {
    for (let total = 1; total <= bank.length; total++) {
      expect(pickQuestions(bank, planFor(bank, total), "s")).toHaveLength(total);
    }
  });

  it("giữ tỉ lệ và chương của bảng đang có, chỉ thêm phần khác khi hết câu", () => {
    const current = plan([5, 5, 0], [1, 2]);
    expect(planFor(bank, 40, current).filter((c) => c.count > 0)).toHaveLength(4);
    expect(totals(planFor(bank, 40, current), "difficulty")).toEqual([20, 20, 0]);
    expect(totals(planFor(bank, 100, current), "chapter")).toEqual([50, 50]);
    expect(totals(planFor(bank, 120, current), "chapter")).toEqual([30, 30, 30, 30]);
  });
});

describe("chương trong đề", () => {
  const question = (n: number, extra = "") => `Câu ${n}: Hỏi ${n}?\n*A. a\nB. b\nC. c\nD. d${extra}`;
  const chapters = (text: string) => parseExam(text).chapters;

  it("đề mục chương áp dụng tới đề mục kế tiếp và không thành chữ thừa", () => {
    const text = `Chương 1: Hàm số\n${question(1)}\n${question(2)}\nCHƯƠNG 2. MŨ\n${question(3, "\nLời giải: Vì vậy.")}\nChương 1\n${question(4)}`;
    const { exam, unassigned } = parseExam(text);
    expect(chapters(text)).toEqual(["Chương 1: Hàm số", "Chương 1: Hàm số", "Chương 2: MŨ", "Chương 1: Hàm số"]);
    expect(exam.exam_meta.detected_warnings).toEqual([]);
    expect(unassigned).toEqual([]);
    expect(exam.questions[2]!.explanation).toBe("Vì vậy.");
  });

  it("lấy tên chương từ chú thích đầu đề", () => {
    const text = `Ghi chú: C1: Tổng quan; C2: Phần cứng.\n${question(1, "\nChương: 2")}\n${question(2)}`;
    expect(chapters(text)).toEqual(["Chương 2: Phần cứng", null]);
  });

  it("mục lục ở đầu đề không gắn chương cho câu", () => {
    expect(chapters(`Chương 1: A\nChương 2: B\n${question(1)}`)).toEqual([null]);
  });

  it("câu nhắc tới chương không bị coi là đề mục", () => {
    const { exam } = parseExam("Câu 1: Đọc đoạn sau.\nChương 2 nói về gì?\n*A. a\nB. b\nChương 3 nói thêm.");
    expect(exam.questions[0]!.content).toContain("Chương 2 nói về gì?");
    expect(parseExam("Câu 1: Hỏi\n*A. a\nB. b\nChương 3 nói thêm.").unassigned).toHaveLength(1);
  });
});

describe("rút câu trong đề đang làm", () => {
  const text = Array.from({ length: 10 }, (_, i) => `Câu ${i + 1} (NB): Hỏi ${i + 1}?\n${i === 0 ? "" : "*"}A. a\nB. b\nC. c\nD. d`).join("\n");
  const draft = draftFromParsed(parseExam(text));
  const cells = (count: number) => [{ chapter: null, difficulty: "nhan_biet", count }];
  const start: Workspace = {
    step: 2,
    draft,
    config: { ...DEFAULT_CONFIG, seed: "TD-TEST" },
    batch: null,
    shuffleError: null, saved: { examId: "e1", updatedAt: null, dirty: true },
  };

  it("chỉ câu được rút vào mã đề, câu lỗi trong ngân hàng không chặn việc trộn", () => {
    expect(chaptersOf(draft.questions)).toEqual([null]);
    const pick = drawQuestions(draft, cells(4), "TD-1");
    expect(pick.ids).not.toContain("q1");
    expect(() => drawQuestions(draft, cells(10), "TD-1")).toThrow();

    const picked = reducer(start, { type: "pick", pick });
    const { batch } = reducer(picked, { type: "go", step: 3 });
    for (const { code } of batch!.variants) {
      expect(printedQuestions(batch!, code).map((q) => q.id).sort()).toEqual([...pick.ids].sort());
    }
    expect(picked.draft!.questions).toHaveLength(10);
  });

  it("đổi số câu ở bước 3 thì trộn lại ngay, kể cả đề không có chương", () => {
    const at3 = reducer(start, { type: "go", step: 3 });
    expect(at3.batch).toBeNull();
    const five = reducer(at3, { type: "pick", pick: drawCount(draft, 5, "TD-1") });
    expect(five.batch!.variants.map((v) => v.layout.length)).toEqual([5, 5, 5, 5]);
    const six = drawCount(five.draft!, 6, "TD-2")!;
    expect(six.seed).toBe("TD-1");
    expect(six.ids).toHaveLength(6);
    expect(drawCount(five.draft!, 10, "TD-2")).toBeNull();
  });

  it("bỏ rút thì dùng lại cả ngân hàng", () => {
    const picked = reducer(start, { type: "pick", pick: drawQuestions(draft, cells(4), "TD-1") });
    expect(toSnapshot(picked.draft!).questions).toHaveLength(4);
    expect(chosenQuestions(reducer(picked, { type: "pick", pick: null }).draft!)).toHaveLength(10);
  });
});
