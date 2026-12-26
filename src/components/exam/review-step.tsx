"use client";

import { ArrowLeft, ArrowRight, ListChecks, Plus } from "lucide-react";
import { type Dispatch, useCallback, useEffect, useRef, useState } from "react";
import type { ToastMessage } from "@/components/ui/toast";
import type { Action, Step } from "@/hooks/use-workspace";
import { type AppliedKey, needsReview, problemsOf } from "@/lib/exam/draft";
import type { DraftQuestion, ExamDraft } from "@/lib/exam/types";
import { AnswerKeyDialog } from "./answer-key-dialog";
import { QuestionCard } from "./question-card";

const hasFixed = (q: DraftQuestion) => q.options.some((o) => o.isFixed);

const FILTERS = [
  { id: "all", label: "Tất cả", test: () => true },
  { id: "review", label: "Cần kiểm tra", test: needsReview },
  { id: "fixed", label: "Có đáp án cố định", test: hasFixed },
] as const;
type FilterId = (typeof FILTERS)[number]["id"];

interface ReviewStepProps {
  draft: ExamDraft;
  dispatch: Dispatch<Action>;
  onStep: (step: Step) => void;
  onToast: (message: ToastMessage) => void;
}

export function ReviewStep({ draft, dispatch, onStep, onToast }: ReviewStepProps) {
  const { questions } = draft;
  // Danh sách câu chốt lúc bấm lọc, để câu đang sửa không biến mất ngay khi hết lỗi.
  const [filter, setFilter] = useState<{ id: FilterId; ids: ReadonlySet<string> | null }>({
    id: "all",
    ids: null,
  });
  const [keyOpen, setKeyOpen] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const scrollToNew = useRef(false);

  // Giữ nguyên hàm này giữa các lần vẽ, nếu không QuestionCard sẽ bị vẽ lại hết.
  const remove = useCallback(
    (question: DraftQuestion, number: number) => {
      dispatch({ type: "remove", id: question.id });
      onToast({
        text: `Đã xóa câu ${number}.`,
        undo: () => dispatch({ type: "insert", question, index: number - 1 }),
      });
    },
    [dispatch, onToast],
  );

  const applyKey = ({ questions: updated, applied, skipped }: AppliedKey) => {
    const note = skipped.length > 0 ? ` Không ghép được câu ${skipped.join(", ")}.` : "";
    dispatch({ type: "questions", questions: updated });
    onToast({
      text: `Đã ghép đáp án cho ${applied} câu.${note}`,
      undo: () => dispatch({ type: "questions", questions }),
    });
    setKeyOpen(false);
  };

  useEffect(() => {
    if (!scrollToNew.current) return;
    scrollToNew.current = false;
    const card = list.current?.lastElementChild;
    card?.scrollIntoView({ block: "center" });
    card?.querySelector("textarea")?.focus({ preventScroll: true });
  }, [questions.length]);

  const show = (id: FilterId) => {
    const { test } = FILTERS.find((f) => f.id === id)!;
    setFilter({ id, ids: id === "all" ? null : new Set(questions.filter(test).map((q) => q.id)) });
  };

  const unanswered = questions.filter((q) => q.options.length > 0 && !q.options.some((o) => o.isCorrect)).length;
  const blocked = questions.filter((q) => problemsOf(q).length > 0).length;
  const visible = questions
    .map((question, i) => ({ question, number: i + 1 }))
    .filter(({ question }) => filter.ids === null || filter.ids.has(question.id));

  const next = () => {
    if (blocked === 0 && questions.length > 0) return onStep(3);
    show("review");
    window.scrollTo({ top: 0 });
    onToast({
      text:
        questions.length === 0
          ? "Đề chưa có câu hỏi nào."
          : `Còn ${blocked} câu chưa trộn được, hãy sửa các câu đang hiện.`,
    });
  };

  return (
    <div>
      <div className="panel mb-4 p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="min-w-0 flex-1">
            <div className="eyebrow">Bước 2 / 3 · Duyệt câu hỏi</div>
            <h1 className="sr-only">Duyệt câu hỏi</h1>
            <input
              aria-label="Tiêu đề đề thi"
              value={draft.title}
              placeholder="Đặt tên cho đề"
              onChange={(e) => dispatch({ type: "details", patch: { title: e.target.value } })}
              className="hover:border-line focus:border-brand-700 mt-0.5 -ml-2 w-full border border-transparent px-2 py-1 text-xl font-bold text-ellipsis outline-none sm:text-2xl"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setKeyOpen(true)} className="btn btn-outline h-10 px-4 text-xs">
              <ListChecks className="text-brand-700 size-4" /> Nhập bảng đáp án
            </button>
            <button
              type="button"
              onClick={() => {
                scrollToNew.current = true;
                show("all");
                dispatch({ type: "add" });
              }}
              className="btn btn-outline h-10 px-4 text-xs"
            >
              <Plus className="text-brand-700 size-4" /> Thêm câu hỏi
            </button>
            <button type="button" onClick={next} className="btn btn-primary h-10 px-5 text-xs">
              Tiếp tục trộn đề <ArrowRight className="size-4" />
            </button>
          </div>
        </div>
        <div className="border-line mt-4 flex flex-wrap items-center gap-1.5 border-t pt-4">
          {FILTERS.map(({ id, label, test }) => (
            <button
              key={id}
              type="button"
              aria-pressed={filter.id === id}
              onClick={() => show(id)}
              className="chip h-9 px-3 text-xs"
            >
              {label} ({questions.filter(test).length})
            </button>
          ))}
        </div>
      </div>

      {unanswered > 0 && (
        <div className="border-warn-300 bg-warn-50 text-warn-800 mb-4 flex flex-wrap items-center justify-between gap-3 border p-4 text-sm">
          <p>
            <strong>{unanswered} câu chưa có đáp án đúng.</strong> Bấm vào chữ cái A, B, C, D ở từng câu, hoặc nhập
            cả bảng đáp án một lần.
          </p>
          <button type="button" onClick={() => setKeyOpen(true)} className="btn btn-outline h-9 px-3 text-xs">
            Nhập bảng đáp án
          </button>
        </div>
      )}

      {draft.notes.length > 0 && (
        <div className="border-warn-300 bg-warn-50 text-warn-800 mb-4 flex items-start justify-between gap-3 border p-4 text-sm">
          <ul className="min-w-0 space-y-1 break-words">
            {draft.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => dispatch({ type: "dismissNotes" })}
            className="shrink-0 text-xs font-bold underline"
          >
            Đã xem
          </button>
        </div>
      )}

      {draft.unassigned.length > 0 && (
        <details className="panel mb-4 p-4 text-sm">
          <summary className="font-semibold">
            Phần chữ không thuộc câu nào ({draft.unassigned.length}) sẽ không được in
          </summary>
          <p className="text-muted mt-2 text-xs">
            Nếu có đoạn văn dùng chung cho nhiều câu, hãy chép vào nội dung câu cần dùng.
          </p>
          {draft.unassigned.map((text, i) => (
            <p key={i} className="border-line bg-field mt-2 max-h-60 overflow-auto border p-3 whitespace-pre-line">
              {text}
            </p>
          ))}
        </details>
      )}

      <div ref={list} className="space-y-3">
        {visible.map(({ question, number }) => (
          <QuestionCard key={question.id} question={question} number={number} dispatch={dispatch} onRemove={remove} />
        ))}
      </div>
      {visible.length === 0 && (
        <p className="panel text-muted p-8 text-center text-sm">
          {questions.length === 0 ? "Đề chưa có câu hỏi nào." : "Không có câu nào khớp bộ lọc này."}
        </p>
      )}

      <div className="panel mt-6 flex flex-col items-center justify-between gap-3 p-4 sm:flex-row">
        <button type="button" onClick={() => onStep(1)} className="btn btn-outline h-10 w-full px-4 text-sm sm:w-auto">
          <ArrowLeft className="size-4" /> Quay lại tải file
        </button>
        <button type="button" onClick={next} className="btn btn-primary h-10 w-full px-6 text-sm sm:w-auto">
          Trộn &amp; xem trước A4 <ArrowRight className="size-4" />
        </button>
      </div>

      {keyOpen && <AnswerKeyDialog questions={questions} onApply={applyKey} onClose={() => setKeyOpen(false)} />}
    </div>
  );
}
