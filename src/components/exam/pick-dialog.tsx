import { Dices } from "lucide-react";
import { useId, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { randomSeed } from "@/lib/exam/batch";
import { drawableQuestions, drawQuestions } from "@/lib/exam/draft";
import type { ExamDraft, QuestionPick } from "@/lib/exam/types";
import { cellKey, chapterOf, chaptersOf, countCells, PickError, planFor, spread } from "@/lib/pick";
import { NumberField } from "./number-field";
import { DIFFICULTIES } from "./question-card";

const LEVELS = [
  ...Object.entries(DIFFICULTIES).map(([id, label]) => ({ id, label })),
  { id: null, label: "Chưa có mức độ" },
];

interface PickDialogProps {
  draft: ExamDraft;
  onPick: (pick: QuestionPick) => void;
  onClose: () => void;
}

export function PickDialog({ draft, onPick, onClose }: PickDialogProps) {
  const fieldId = useId();
  const bank = drawableQuestions(draft.questions);
  const chapters = chaptersOf(bank);
  const available = countCells(bank);
  const inCell = (chapter: string | null, level: string | null) =>
    available.get(cellKey({ chapter, difficulty: level })) ?? 0;
  const levels = LEVELS.filter(({ id }) => bank.some((q) => q.difficulty === id));

  // Số câu cần rút theo cellKey. Mở lại thì giữ bảng của lần rút trước.
  const [counts, setCounts] = useState<ReadonlyMap<string, number>>(
    () =>
      new Map(
        draft.pick?.plan.map((cell) => [cellKey(cell), Math.min(cell.count, inCell(cell.chapter, cell.difficulty))]),
      ),
  );
  const [skipped, setSkipped] = useState<ReadonlySet<string | null>>(new Set());
  const [seed, setSeed] = useState(randomSeed);
  const [error, setError] = useState<string | null>(null);

  const countIn = (from: ReadonlyMap<string, number>, chapter: string | null, level: string | null) =>
    from.get(cellKey({ chapter, difficulty: level })) ?? 0;
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const levelTotal = (level: string | null) => sum(chapters.map((c) => countIn(counts, c, level)));
  const chapterTotal = (chapter: string | null) => sum(levels.map((l) => countIn(counts, chapter, l.id)));
  const total = sum(levels.map((l) => levelTotal(l.id)));

  // Chia lại số câu của một mức độ cho các chương đang chọn.
  const spreadLevel = (
    from: ReadonlyMap<string, number>,
    level: string | null,
    count: number,
    without: ReadonlySet<string | null>,
  ) => {
    const next = new Map(from);
    const shares = spread(
      count,
      chapters.map((c) => ({
        available: without.has(c) ? 0 : inCell(c, level),
        others: sum(levels.filter((l) => l.id !== level).map((l) => countIn(from, c, l.id))),
      })),
    );
    chapters.forEach((c, i) => next.set(cellKey({ chapter: c, difficulty: level }), shares[i]!));
    return next;
  };

  const change = (next: ReadonlyMap<string, number>) => {
    setCounts(next);
    setError(null);
  };

  const toggleChapter = (chapter: string | null) => {
    const without = new Set(skipped);
    if (!without.delete(chapter)) without.add(chapter);
    setSkipped(without);
    change(levels.reduce((all, l) => spreadLevel(all, l.id, levelTotal(l.id), without), counts));
  };

  const plan = chapters.flatMap((chapter) =>
    levels.map(({ id }) => ({ chapter, difficulty: id, count: countIn(counts, chapter, id) })),
  );
  const usable = bank.filter((q) => !skipped.has(chapterOf(q)));

  const pick = () => {
    try {
      onPick(drawQuestions(draft, plan, seed.trim() || randomSeed()));
    } catch (e) {
      if (!(e instanceof PickError)) throw e;
      setError(e.message);
    }
  };

  const left = draft.questions.length - bank.length;
  const cell = "border-line border px-1 py-2 align-top sm:px-2";
  return (
    <Dialog
      wide
      title="Rút câu ngẫu nhiên"
      description={`Ngân hàng có ${bank.length} câu rút được. Mọi mã đề sẽ dùng chung các câu được rút.`}
      onClose={onClose}
    >
      {left > 0 && (
        <p className="border-warn-300 bg-warn-50 text-warn-800 mb-3 border p-3 text-sm">
          {left} câu chưa rút được vì còn thiếu đáp án đúng hoặc nội dung, hoặc dùng chung đoạn văn với câu như vậy.
        </p>
      )}
      <p className="text-muted mb-3 text-sm">
        {chapters.length > 1
          ? "Nhập số câu ở dòng đầu, cả đề hoặc từng mức độ, web tự chia đều cho các chương. Có thể sửa từng ô hoặc bỏ chọn chương không ra."
          : levels.length > 1
            ? "Nhập số câu của cả đề hoặc của từng mức độ."
            : "Nhập số câu cần rút."}
      </p>

      <div className="overflow-x-auto [&_.field]:px-1! [&_.field]:text-center [&_.field]:[appearance:textfield] [&_.field::-webkit-inner-spin-button]:appearance-none">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-canvas">
              <th scope="col" className={`${cell} text-left`}>
                {chapters.length > 1 ? "Chương" : ""}
              </th>
              {levels.map(({ id, label }) => (
                <th key={label} scope="col" className={`${cell} min-w-14 text-xs sm:min-w-20`}>
                  {id === null && levels.length === 1 ? "Số câu" : label}
                </th>
              ))}
              <th scope="col" className={`${cell} min-w-14 text-xs sm:min-w-20`}>
                Tổng
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="bg-brand-50">
              <th scope="row" className={`${cell} text-left`}>
                Cả đề
              </th>
              {levels.map(({ id, label }, i) => {
                const max = sum(chapters.filter((c) => !skipped.has(c)).map((c) => inCell(c, id)));
                return (
                  <td key={label} className={cell}>
                    <label htmlFor={`${fieldId}-all-${i}`} className="sr-only">
                      Tổng số câu {label}
                    </label>
                    <NumberField
                      id={`${fieldId}-all-${i}`}
                      min={0}
                      max={max}
                      value={levelTotal(id)}
                      onCommit={(count) => change(spreadLevel(counts, id, count, skipped))}
                    />
                    <div className="text-muted mt-1 text-center text-xs">có {max}</div>
                  </td>
                );
              })}
              <td className={`${cell} text-center font-bold`}>
                {levels.length > 1 ? (
                  <>
                    <label htmlFor={`${fieldId}-all`} className="sr-only">
                      Tổng số câu cả đề
                    </label>
                    <NumberField
                      id={`${fieldId}-all`}
                      min={0}
                      max={usable.length}
                      value={total}
                      onCommit={(count) =>
                        change(new Map(planFor(usable, count, plan).map((c) => [cellKey(c), c.count])))
                      }
                    />
                    <div className="text-muted mt-1 text-xs font-normal">có {usable.length}</div>
                  </>
                ) : (
                  total
                )}
              </td>
            </tr>
            {chapters.length > 1 &&
              chapters.map((chapter, row) => (
                <tr key={chapter ?? ""} className={skipped.has(chapter) ? "opacity-55" : ""}>
                  <th scope="row" className={`${cell} min-w-24 text-left font-medium sm:min-w-32`}>
                    <label className="flex items-start gap-2">
                      <input
                        type="checkbox"
                        checked={!skipped.has(chapter)}
                        onChange={() => toggleChapter(chapter)}
                        className="accent-brand-700 mt-0.5 size-4 shrink-0"
                      />
                      {chapter ?? "Chưa có chương"}
                    </label>
                  </th>
                  {levels.map(({ id, label }, i) => {
                    const max = skipped.has(chapter) ? 0 : inCell(chapter, id);
                    return (
                      <td key={label} className={cell}>
                        <label htmlFor={`${fieldId}-${row}-${i}`} className="sr-only">
                          Số câu {label}, {chapter ?? "chưa có chương"}
                        </label>
                        <NumberField
                          id={`${fieldId}-${row}-${i}`}
                          min={0}
                          max={max}
                          value={countIn(counts, chapter, id)}
                          onCommit={(count) =>
                            change(new Map(counts).set(cellKey({ chapter, difficulty: id }), count))
                          }
                        />
                        <div className="text-muted mt-1 text-center text-xs">có {max}</div>
                      </td>
                    );
                  })}
                  <td className={`${cell} text-center font-semibold`}>{chapterTotal(chapter)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="min-w-0 flex-1">
          <label htmlFor={`${fieldId}-seed`} className="mb-1.5 block text-xs font-bold">
            Mã rút câu (seed)
          </label>
          <input
            id={`${fieldId}-seed`}
            value={seed}
            onChange={(e) => setSeed(e.target.value)}
            className="field h-10 max-w-60 font-mono"
          />
          <p className="text-muted mt-1.5 text-xs">
            Cùng ngân hàng, cùng bảng số câu và cùng mã này thì luôn rút ra đúng các câu cũ.
          </p>
        </div>
        <button type="button" onClick={pick} className="btn btn-primary h-11 px-6 text-sm">
          <Dices className="size-4" /> Rút {total} câu
        </button>
      </div>
      <div aria-live="polite">
        {error && <p className="border-warn-300 bg-warn-50 text-warn-800 mt-3 border p-3 text-sm">{error}</p>}
      </div>
    </Dialog>
  );
}
