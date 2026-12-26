"use client";

import { ArrowLeft, Copy, Dices, Printer, Shuffle, Table } from "lucide-react";
import { type Dispatch, type ReactNode, useMemo, useState } from "react";
import { flushSync } from "react-dom";
import { AnswerKeyTable } from "@/components/print/answer-key-table";
import { ExamSheet } from "@/components/print/exam-sheet";
import type { ToastMessage } from "@/components/ui/toast";
import type { Action, Step, Workspace } from "@/hooks/use-workspace";
import { answerMatrix, toCsv, toTsv } from "@/lib/answer-key";
import { MAX_CODES, printedQuestions, randomSeed } from "@/lib/exam/batch";
import { chosenQuestions, drawableQuestions, drawCount, problemsOf, toSnapshot } from "@/lib/exam/draft";
import type { ExamDraft, QuestionPick, ShuffleConfig } from "@/lib/exam/types";
import { PickError } from "@/lib/pick";
import { sameData } from "@/lib/same-data";
import { NumberField } from "./number-field";
import { PickDialog } from "./pick-dialog";

const COUNTS = [2, 4, 6, 8];

const TOGGLES = [
  { key: "shuffleQuestions", label: "Trộn thứ tự câu hỏi" },
  { key: "shuffleOptions", label: "Đảo đáp án A / B / C / D" },
  { key: "keepFixed", label: "Giữ nguyên đáp án đã ghim cố định" },
] as const satisfies { key: keyof ShuffleConfig; label: string }[];

interface ShuffleStepProps {
  state: Workspace;
  draft: ExamDraft;
  dispatch: Dispatch<Action>;
  onStep: (step: Step) => void;
  onToast: (message: ToastMessage) => void;
}

export function ShuffleStep({ state, draft, dispatch, onStep, onToast }: ShuffleStepProps) {
  const { batch, config, shuffleError } = state;
  const [view, setView] = useState<"sheet" | "key">("sheet");
  const [selected, setSelected] = useState<string | null>(null);
  // Chỉ dựng tất cả mã đề lúc in, vì đề dài nhân nhiều mã thì rất nặng.
  const [printingAll, setPrintingAll] = useState(false);

  const [picking, setPicking] = useState(false);
  const [countError, setCountError] = useState<string | null>(null);

  const chosen = chosenQuestions(draft);
  const drawable = drawableQuestions(draft.questions).length;
  const blocked = chosen.filter((q) => problemsOf(q).length > 0).length;
  const canShuffle = blocked === 0 && chosen.length > 0;
  const edited = useMemo(
    () => batch !== null && !sameData(toSnapshot(draft), batch.snapshot),
    [batch, draft],
  );
  const matrix = useMemo(() => answerMatrix(batch?.variants ?? []), [batch]);

  const codes = batch?.variants.map((v) => v.code) ?? [];
  const code = selected !== null && codes.includes(selected) ? selected : codes[0];
  const setConfig = (patch: Partial<ShuffleConfig>) => dispatch({ type: "config", patch });

  const reshuffle = (seed: string) => {
    const previous = state;
    dispatch({ type: "reshuffle", seed });
    onToast({
      text: `Đã trộn lại ${config.count} mã đề.`,
      undo: batch ? () => dispatch({ type: "restore", workspace: previous }) : undefined,
    });
  };

  const applyPick = (pick: QuestionPick | null) => {
    const previous = state;
    dispatch({ type: "pick", pick });
    setPicking(false);
    setCountError(null);
    onToast({
      text: `Mỗi đề có ${pick?.ids.length ?? draft.questions.length} câu.`,
      undo: () => dispatch({ type: "restore", workspace: previous }),
    });
  };

  const setQuestionCount = (count: number) => {
    try {
      applyPick(drawCount(draft, count, randomSeed()));
    } catch (error) {
      if (!(error instanceof PickError)) throw error;
      setCountError(error.message);
    }
  };

  const print = async (what: "sheet" | "key" | "all") => {
    flushSync(() => {
      if (what !== "all") setView(what);
      setPrintingAll(what === "all");
    });
    // Hình vừa đưa vào trang phải hiện xong, nếu không bản in sẽ bị trống chỗ đó.
    const pending = [...document.images].filter((image) => !image.complete);
    if (pending.length > 0) await Promise.allSettled(pending.map((image) => image.decode()));
    // Trình duyệt lấy tên trang làm tên file PDF.
    const pageTitle = document.title;
    const name = { sheet: `mã ${code}`, key: "bảng đáp án", all: "tất cả mã đề" }[what];
    document.title = `${draft.title || "Đề trắc nghiệm"} - ${name}`;
    window.addEventListener(
      "afterprint",
      () => {
        document.title = pageTitle;
        setPrintingAll(false);
      },
      { once: true },
    );
    window.print();
  };

  const downloadCsv = () => {
    const url = URL.createObjectURL(new Blob([toCsv(matrix)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `dap-an-${batch?.config.seed}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(toTsv(matrix));
      onToast({ text: "Đã sao chép. Dán vào Excel hoặc Word để có bảng." });
    } catch {
      onToast({ text: "Trình duyệt không cho sao chép. Hãy tải file .csv." });
    }
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-12">
      <aside className="panel space-y-4 p-5 lg:col-span-4 print:hidden">
        <div>
          <div className="eyebrow">Bước 3 / 3 · Trộn và xuất đề</div>
          <h1 className="mt-0.5 text-lg font-bold">Thiết lập bộ mã đề</h1>
        </div>

        <Field label="Tên trường / Trung tâm" id="school">
          <input
            id="school"
            value={draft.school}
            placeholder="Ví dụ: THPT Nguyễn Du"
            onChange={(e) => dispatch({ type: "details", patch: { school: e.target.value } })}
            className="field h-10"
          />
        </Field>
        <Field label="Tiêu đề đề thi" id="title">
          <input
            id="title"
            value={draft.title}
            onChange={(e) => dispatch({ type: "details", patch: { title: e.target.value } })}
            className="field h-10"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Thời gian (phút)" id="duration">
            <NumberField
              id="duration"
              min={1}
              max={300}
              value={draft.durationMinutes}
              onCommit={(durationMinutes) => dispatch({ type: "details", patch: { durationMinutes } })}
            />
          </Field>
          <Field label="Mã đề bắt đầu" id="start-code">
            <NumberField
              id="start-code"
              min={1}
              max={9999}
              value={config.startCode}
              onCommit={(startCode) => setConfig({ startCode })}
            />
          </Field>
        </div>

        <Field label={`Số câu mỗi đề (tối đa ${drawable})`} id="question-count">
          <div className="grid grid-cols-5 gap-1.5">
            <div className="col-span-2">
              <NumberField
                id="question-count"
                min={1}
                max={drawable}
                value={chosen.length}
                onCommit={setQuestionCount}
              />
            </div>
            <button
              type="button"
              onClick={() => setPicking(true)}
              className="btn btn-outline col-span-3 h-10 px-2 text-xs"
            >
              <Dices className="text-brand-700 size-4" /> Theo chương, mức độ
            </button>
          </div>
          <p className="text-muted mt-1.5 text-xs">
            Nhập ít hơn thì web rút ngẫu nhiên. Các mã đề dùng chung những câu được rút.
          </p>
          {countError && (
            <p role="alert" className="border-warn-300 bg-warn-50 text-warn-800 mt-2 border p-2 text-xs">
              {countError}
            </p>
          )}
        </Field>

        <Field label={`Số lượng mã đề (tối đa ${MAX_CODES})`} id="count">
          <div className="grid grid-cols-5 gap-1.5">
            {COUNTS.map((count) => (
              <button
                key={count}
                type="button"
                aria-label={`${count} mã đề`}
                aria-pressed={config.count === count}
                onClick={() => setConfig({ count })}
                className="chip h-10 text-sm"
              >
                {count}
              </button>
            ))}
            <NumberField
              id="count"
              min={1}
              max={MAX_CODES}
              value={config.count}
              onCommit={(count) => setConfig({ count })}
            />
          </div>
        </Field>

        <div className="space-y-2">
          {TOGGLES.map(({ key, label }) => (
            <label key={key} className="flex min-h-7 items-center gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={config[key]}
                onChange={(e) => setConfig({ [key]: e.target.checked })}
                className="accent-brand-700 size-4"
              />
              {label}
            </label>
          ))}
        </div>

        <div className="border-line bg-canvas border p-3">
          <label htmlFor="seed" className="mb-1.5 block text-xs font-bold">
            Mã trộn (seed)
          </label>
          <input
            id="seed"
            // Vẽ lại ô khi seed đổi từ nơi khác.
            key={config.seed}
            defaultValue={config.seed}
            onBlur={(e) => {
              const seed = e.target.value.trim();
              if (seed === "") e.target.value = config.seed;
              else if (seed !== config.seed) setConfig({ seed });
            }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
            className="field h-9 font-mono"
          />
          <p className="text-muted mt-1.5 text-xs">Nhập lại seed cũ với cùng đề để có lại đúng bộ mã đó.</p>
          {draft.pick && (
            <p className="text-muted mt-1.5 text-xs">
              {chosen.length} câu rút từ ngân hàng {draft.questions.length} câu, mã rút câu{" "}
              <span className="font-mono">{draft.pick.seed}</span>.
            </p>
          )}
        </div>

        <button
          type="button"
          disabled={!canShuffle}
          onClick={() => reshuffle(randomSeed())}
          className="btn btn-primary h-11 w-full text-sm"
        >
          <Shuffle className="size-4" /> Trộn lại bộ mã đề
        </button>

        {batch && (
          <div className="border-line grid gap-2 border-t pt-4">
            <button type="button" onClick={() => void print("all")} className="btn btn-outline h-10 text-xs">
              <Printer className="text-brand-700 size-4" /> In / lưu PDF tất cả {codes.length} mã
            </button>
            <button type="button" onClick={() => void print("sheet")} className="btn btn-outline h-10 text-xs">
              <Printer className="text-brand-700 size-4" /> In / lưu PDF mã {code}
            </button>
            <button type="button" onClick={() => void print("key")} className="btn btn-outline h-10 text-xs">
              <Printer className="text-brand-700 size-4" /> In bảng đáp án
            </button>
            <button type="button" onClick={downloadCsv} className="btn btn-soft h-10 text-xs">
              <Table className="size-4" /> Tải bảng đáp án (.csv)
            </button>
          </div>
        )}
        <button type="button" onClick={() => onStep(2)} className="btn btn-outline h-10 w-full text-xs">
          <ArrowLeft className="size-4" /> Quay lại sửa câu hỏi
        </button>
      </aside>

      <section className="min-w-0 lg:col-span-8">
        {shuffleError && <Notice>{shuffleError}</Notice>}
        {!canShuffle && (
          <Notice action={{ label: "Sửa câu hỏi", onClick: () => onStep(2) }}>
            {chosen.length === 0
              ? "Đề chưa có câu hỏi nào."
              : `Còn ${blocked} câu chưa trộn được vì thiếu đáp án đúng hoặc nội dung.`}
          </Notice>
        )}
        {edited && canShuffle && (
          <Notice action={{ label: "Trộn lại theo đề mới", onClick: () => reshuffle(config.seed) }}>
            Câu hỏi đã được sửa sau khi trộn. Bộ mã bên dưới vẫn là bản cũ, khớp với đề đã in trước đó.
          </Notice>
        )}

        {batch && code !== undefined && (
          <>
            <div className="panel mb-4 flex flex-wrap items-center justify-between gap-3 p-3 print:hidden">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  aria-pressed={view === "sheet"}
                  onClick={() => setView("sheet")}
                  className="chip h-9 px-3 text-xs sm:px-4"
                >
                  Xem trước đề A4
                </button>
                <button
                  type="button"
                  aria-pressed={view === "key"}
                  onClick={() => setView("key")}
                  className="chip h-9 px-3 text-xs sm:px-4"
                >
                  Bảng đáp án
                </button>
              </div>
              {view === "sheet" ? (
                <div role="group" aria-label="Chọn mã đề" className="flex flex-wrap gap-1">
                  {codes.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={c === code}
                      onClick={() => setSelected(c)}
                      className="chip h-9 px-2.5 font-mono text-xs"
                    >
                      {c}
                    </button>
                  ))}
                </div>
              ) : (
                <button type="button" onClick={copyKey} className="btn btn-outline h-9 px-3 text-xs">
                  <Copy className="text-brand-700 size-3.5" /> Sao chép bảng
                </button>
              )}
            </div>

            <div className={printingAll ? "print:hidden" : ""}>
              {view === "sheet" ? (
                <div className="panel p-5 shadow-[0_12px_28px_-18px_rgba(17,34,23,0.25)] sm:p-10 print:border-0 print:p-0 print:shadow-none">
                  <ExamSheet header={draft} code={code} questions={printedQuestions(batch, code)} />
                </div>
              ) : (
                <div className="panel p-5 print:border-0 print:p-0">
                  <h2 className="font-bold">Bảng đáp án: {draft.title || "Đề trắc nghiệm"}</h2>
                  <p className="text-muted mt-0.5 mb-4 text-xs">
                    Mã trộn <span className="font-mono">{batch.config.seed}</span>
                    {draft.pick && (
                      <>
                        {" "}
                        · Mã rút câu <span className="font-mono">{draft.pick.seed}</span>
                      </>
                    )}
                  </p>
                  <div className="overflow-x-auto print:overflow-visible">
                    <AnswerKeyTable rows={matrix} />
                  </div>
                </div>
              )}
            </div>
            {printingAll && (
              <div className="hidden print:block">
                {codes.map((c) => (
                  <div key={c} className="break-after-page last:break-after-auto">
                    <ExamSheet header={draft} code={c} questions={printedQuestions(batch, c)} />
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </section>
      {picking && <PickDialog draft={draft} onPick={applyPick} onClose={() => setPicking(false)} />}
    </div>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-xs font-bold">
        {label}
      </label>
      {children}
    </div>
  );
}

interface NoticeProps {
  children: ReactNode;
  action?: { label: string; onClick: () => void };
}

function Notice({ children, action }: NoticeProps) {
  return (
    <div className="border-warn-300 bg-warn-50 text-warn-800 mb-4 flex flex-wrap items-center justify-between gap-3 border p-4 text-sm print:hidden">
      <p className="min-w-0 flex-1 basis-60">{children}</p>
      {action && (
        <button type="button" onClick={action.onClick} className="btn btn-outline h-9 px-3 text-xs">
          {action.label}
        </button>
      )}
    </div>
  );
}
