"use client";

import { Lock, LockOpen, Plus, Trash2, X } from "lucide-react";
import { type Dispatch, memo } from "react";
import { RichText } from "@/components/ui/rich-text";
import type { Action } from "@/hooks/use-workspace";
import { letterOf, MAX_OPTIONS, problemsOf, setCorrect } from "@/lib/exam/draft";
import type { DraftOption, DraftQuestion } from "@/lib/exam/types";
import { hasFormat } from "@/lib/rich-text";

export const DIFFICULTIES = {
  nhan_biet: "Nhận biết",
  thong_hieu: "Thông hiểu",
  van_dung: "Vận dụng",
  van_dung_cao: "Vận dụng cao",
} satisfies Record<NonNullable<DraftQuestion["difficulty"]>, string>;

export const CHAPTER_LIST_ID = "chapters";

interface QuestionCardProps {
  question: DraftQuestion;
  number: number;
  dispatch: Dispatch<Action>;
  onRemove: (question: DraftQuestion, number: number) => void;
}

// memo để gõ ở một câu không phải vẽ lại cả trăm câu còn lại.
export const QuestionCard = memo(function QuestionCard({
  question,
  number,
  dispatch,
  onRemove,
}: QuestionCardProps) {
  const { options } = question;
  const update = (change: (q: DraftQuestion) => DraftQuestion) =>
    dispatch({ type: "question", id: question.id, update: change });
  const patchOption = (index: number, patch: Partial<DraftOption>) =>
    update((q) => ({ ...q, options: q.options.map((o, i) => (i === index ? { ...o, ...patch } : o)) }));

  const problems = problemsOf(question);
  const formatted = hasFormat(question.content) || options.some((o) => hasFormat(o.content));
  const hasMedia = [question.content, ...options.map((o) => o.content)].some((t) => /\[(?:math\]|hình:)/.test(t));
  const flagged = problems.length > 0 || question.warning !== null;

  return (
    <article
      aria-label={`Câu ${number}`}
      className={`border bg-white p-4 [contain-intrinsic-size:auto_260px] [content-visibility:auto] sm:p-5 ${
        flagged ? "border-warn-500" : "border-line"
      }`}
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="bg-ink px-2 py-0.5 font-mono text-xs font-bold text-white">Câu {number}</h2>
          <select
            aria-label={`Mức độ câu ${number}`}
            value={question.difficulty ?? ""}
            onChange={(e) => {
              const difficulty = (e.target.value || null) as DraftQuestion["difficulty"];
              update((q) => ({ ...q, difficulty }));
            }}
            className="border-line text-muted h-8 border bg-white px-1.5 text-xs font-semibold"
          >
            <option value="">Chưa có mức độ</option>
            {Object.entries(DIFFICULTIES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <input
            aria-label={`Chương câu ${number}`}
            list={CHAPTER_LIST_ID}
            value={question.chapter ?? ""}
            title={question.chapter ?? undefined}
            placeholder="Chưa có chương"
            onChange={(e) => {
              const chapter = e.target.value || null;
              update((q) => ({ ...q, chapter }));
            }}
            className="border-line text-muted h-8 w-44 border bg-white px-2 text-xs font-semibold text-ellipsis"
          />
          <label className="text-muted flex h-8 items-center gap-1.5 text-xs font-medium">
            <input
              type="checkbox"
              checked={question.shuffleOptions}
              onChange={(e) => {
                const shuffleOptions = e.target.checked;
                update((q) => ({ ...q, shuffleOptions }));
              }}
              className="accent-brand-700 size-4"
            />
            Đảo đáp án
          </label>
        </div>
        <button
          type="button"
          onClick={() => onRemove(question, number)}
          aria-label={`Xóa câu ${number}`}
          className="btn btn-outline text-muted! size-9 shrink-0 enabled:hover:border-red-400! enabled:hover:bg-red-50! enabled:hover:text-red-700!"
        >
          <Trash2 className="size-4" />
        </button>
      </div>

      {flagged && (
        <div className="border-warn-300 bg-warn-50 text-warn-800 mb-3 border px-3 py-2 text-xs">
          {problems.length > 0 && <p className="font-semibold">{problems.join(". ")}.</p>}
          {question.warning && (
            <p className="flex items-center justify-between gap-3">
              <span>{question.warning}</span>
              <button
                type="button"
                onClick={() => update((q) => ({ ...q, warning: null }))}
                className="shrink-0 py-1 font-bold underline"
              >
                Đã xem
              </button>
            </p>
          )}
        </div>
      )}

      <textarea
        aria-label={`Nội dung câu ${number}`}
        rows={2}
        value={question.content}
        placeholder="Nội dung câu hỏi"
        onChange={(e) => {
          const content = e.target.value;
          update((q) => ({ ...q, content }));
        }}
        className="field border-line! focus:border-brand-700! bg-field! mb-3 field-sizing-content p-2.5! font-medium"
      />

      <div role="group" aria-label={`Đáp án câu ${number}`} className="grid gap-2 md:grid-cols-2">
        {options.map((option, i) => (
          <div
            key={i}
            className={`flex items-center gap-2 border px-2.5 py-1.5 ${
              option.isCorrect ? "border-brand-700 bg-brand-50" : "border-line bg-white"
            }`}
          >
            <button
              type="button"
              aria-pressed={option.isCorrect}
              aria-label={`Chọn ${letterOf(i)} là đáp án đúng`}
              title="Chọn làm đáp án đúng"
              onClick={() => update((q) => setCorrect(q, i))}
              className="border-line-strong text-muted hover:border-brand-700 aria-pressed:border-brand-700 aria-pressed:bg-brand-700 flex size-8 shrink-0 items-center justify-center border bg-white font-mono text-sm font-bold aria-pressed:text-white"
            >
              {letterOf(i)}
            </button>
            <textarea
              aria-label={`Đáp án ${letterOf(i)}`}
              rows={1}
              value={option.content}
              placeholder={`Đáp án ${letterOf(i)}`}
              onChange={(e) => patchOption(i, { content: e.target.value })}
              className="field-sizing-content min-w-0 flex-1 resize-none bg-transparent py-1 text-base outline-none sm:text-sm"
            />
            <button
              type="button"
              aria-pressed={option.isFixed}
              aria-label={`Ghim vị trí đáp án ${letterOf(i)}`}
              title="Giữ nguyên vị trí đáp án này khi trộn"
              onClick={() => patchOption(i, { isFixed: !option.isFixed })}
              className="border-line text-muted hover:border-brand-700 aria-pressed:border-brand-800 aria-pressed:bg-brand-800 flex h-8 shrink-0 items-center gap-1 border bg-white px-2 text-[11px] font-bold aria-pressed:text-white"
            >
              {option.isFixed ? <Lock className="size-3" /> : <LockOpen className="size-3" />}
              <span className="hidden sm:inline">{option.isFixed ? "Cố định" : "Ghim"}</span>
            </button>
            {options.length > 2 && i === options.length - 1 && (
              <button
                type="button"
                aria-label={`Bỏ đáp án ${letterOf(i)}`}
                title="Bỏ đáp án này"
                onClick={() => update((q) => ({ ...q, options: q.options.slice(0, -1) }))}
                className="text-muted flex size-8 shrink-0 items-center justify-center hover:text-red-700"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        ))}
        {options.length < MAX_OPTIONS && (
          <button
            type="button"
            onClick={() =>
              update((q) => ({
                ...q,
                options: [...q.options, { content: "", isCorrect: false, isFixed: false }],
              }))
            }
            className="text-muted hover:text-brand-800 flex min-h-9 items-center gap-1.5 justify-self-start px-1 text-xs font-semibold"
          >
            <Plus className="size-3.5" /> Thêm đáp án {letterOf(options.length)}
          </button>
        )}
      </div>

      {formatted && (
        <div className="border-line mt-3 border-t pt-3 text-sm">
          <p className="text-muted mb-1 text-xs font-semibold">Khi in ra</p>
          {hasMedia && (
            <p className="text-muted mb-2 text-xs">
              Phần [hình:…] và [math]…[/math] ở ô trên là mã của hình và công thức, hãy giữ nguyên khi sửa chữ.
            </p>
          )}
          <p className="break-words whitespace-pre-line">
            <RichText text={question.content} />
          </p>
          <p className="flex flex-wrap gap-x-5">
            {options.map((option, i) => (
              <span key={i} className="min-w-0 break-words">
                <strong>{letterOf(i)}.</strong> <RichText text={option.content} />
              </span>
            ))}
          </p>
        </div>
      )}

      {question.explanation && (
        <details className="mt-3 text-sm">
          <summary className="text-brand-800 text-xs font-semibold">Lời giải</summary>
          <p className="text-muted mt-1.5 whitespace-pre-line"><RichText text={question.explanation} /></p>
        </details>
      )}
    </article>
  );
});
