"use client";

import { ArrowLeft, ArrowRight, Dices, ListChecks, Plus } from "lucide-react";
import { type Dispatch, Fragment, useCallback, useEffect, useRef, useState } from "react";
import { RichText } from "@/components/ui/rich-text";
import type { ToastMessage } from "@/components/ui/toast";
import type { Action, Step } from "@/hooks/use-workspace";
import { type AppliedKey, chosenQuestions, needsReview, problemsOf, removeGroup, setGroup } from "@/lib/exam/draft";
import type { DraftQuestion, ExamDraft, QuestionPick } from "@/lib/exam/types";
import { chaptersOf } from "@/lib/pick";
import { AnswerKeyDialog } from "./answer-key-dialog";
import { PassageCard, PassageForm, type PassageValue } from "./passage-card";
import { PickDialog } from "./pick-dialog";
import { CHAPTER_LIST_ID, DIFFICULTIES, QuestionCard } from "./question-card";

const hasFixed = (q: DraftQuestion) => q.options.some((o) => o.isFixed);

const FILTERS = [
  { id: "all", label: "Tất cả", test: () => true },
  { id: "review", label: "Cần kiểm tra", test: needsReview },
  { id: "fixed", label: "Có đáp án cố định", test: hasFixed },
] as const;
type FilterId = (typeof FILTERS)[number]["id"] | "picked";

function levelSummary(questions: readonly DraftQuestion[]): string {
  return Object.entries(DIFFICULTIES)
    .map(([level, label]) => ({ label, count: questions.filter((q) => q.difficulty === level).length }))
    .filter(({ count }) => count > 0)
    .map(({ label, count }) => `${count} ${label}`)
    .join(", ");
}

interface ReviewStepProps {
  draft: ExamDraft;
  dispatch: Dispatch<Action>;
  onStep: (step: Step) => void;
  onToast: (message: ToastMessage) => void;
}

export function ReviewStep({ draft, dispatch, onStep, onToast }: ReviewStepProps) {
  const { questions, pick } = draft;
  const chosen = chosenQuestions(draft);
  // Danh sách câu chốt lúc bấm lọc, để câu đang sửa không biến mất ngay khi hết lỗi.
  const [filter, setFilter] = useState<{ id: FilterId; ids: ReadonlySet<string> | null }>(() => (pick ? { id: "picked", ids: new Set(pick.ids) } : { id: "all", ids: null }));
  const [keyOpen, setKeyOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [attaching, setAttaching] = useState<number | null>(null);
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

  const show = (id: (typeof FILTERS)[number]["id"]) => {
    const { test } = FILTERS.find((f) => f.id === id)!;
    setFilter({ id, ids: id === "all" ? null : new Set(questions.filter(test).map((q) => q.id)) });
  };

  const applyPick = (next: QuestionPick | null) => {
    const apply = (value: QuestionPick | null) => {
      dispatch({ type: "pick", pick: value });
      setFilter(value ? { id: "picked", ids: new Set(value.ids) } : { id: "all", ids: null });
    };
    apply(next);
    setPicking(false);
    onToast({
      text: next ? `Đã rút ${next.ids.length} câu từ ngân hàng ${questions.length} câu.` : `Đã dùng lại cả ${questions.length} câu.`,
      undo: () => apply(pick),
    });
  };

  // Mỗi đoạn dùng chung hiện trên câu đầu tiên đang hiện của nhóm.
  const passageOf = (id: string): PassageValue | null => {
    const group = draft.groups.find((g) => g.id === id);
    if (!group) return null;
    return {
      passage: group.passage,
      from: questions.findIndex((q) => q.groupId === id) + 1,
      to: questions.map((q) => q.groupId).lastIndexOf(id) + 1,
    };
  };

  const attach = (index: number, value: PassageValue) => {
    setAttaching(null);
    dispatch({
      type: "draft",
      update: (d) =>
        setGroup({ ...d, unassigned: d.unassigned.filter((_, i) => i !== index) }, { id: null, ...value }),
    });
  };

  const unanswered = chosen.filter((q) => q.options.length > 0 && !q.options.some((o) => o.isCorrect)).length;
  const blocked = chosen.filter((q) => problemsOf(q).length > 0);
  const visible = questions
    .map((question, i) => ({ question, number: i + 1 }))
    .filter(({ question }) => filter.ids === null || filter.ids.has(question.id));

  const next = () => {
    if (blocked.length === 0 && chosen.length > 0) return onStep(3);
    setFilter({ id: "review", ids: new Set(blocked.map((q) => q.id)) });
    window.scrollTo({ top: 0 });
    onToast({
      text:
        chosen.length === 0
          ? "Đề chưa có câu hỏi nào."
          : `Còn ${blocked.length} câu chưa trộn được, hãy sửa các câu đang hiện.`,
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
            <button type="button" onClick={() => setPicking(true)} className="btn btn-outline h-10 px-4 text-xs">
              <Dices className="text-brand-700 size-4" /> Rút câu ngẫu nhiên
            </button>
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
          {pick && (
            <button
              type="button"
              aria-pressed={filter.id === "picked"}
              onClick={() => setFilter({ id: "picked", ids: new Set(pick.ids) })}
              className="chip h-9 px-3 text-xs"
            >
              Đã rút ({chosen.length})
            </button>
          )}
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

      {pick && (
        <div className="border-brand-200 bg-brand-50 mb-4 flex flex-wrap items-center justify-between gap-3 border p-4 text-sm">
          <div className="min-w-0 flex-1 basis-60">
            <p>
              <strong>
                Đề gồm {chosen.length} câu rút từ ngân hàng {questions.length} câu
              </strong>
              {levelSummary(chosen) && `: ${levelSummary(chosen)}`}.
            </p>
            <p className="text-muted mt-1 text-xs">
              Mã rút câu <span className="font-mono">{pick.seed}</span>. Câu thêm mới chỉ vào ngân hàng, muốn dùng thì rút lại.
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => setPicking(true)} className="btn btn-outline h-9 px-3 text-xs">
              Rút lại
            </button>
            <button type="button" onClick={() => applyPick(null)} className="btn btn-outline h-9 px-3 text-xs">
              Dùng cả {questions.length} câu
            </button>
          </div>
        </div>
      )}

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
            Nếu là lời dẫn hoặc đoạn văn dùng chung, hãy bấm “In kèm câu hỏi” và chọn các câu cần dùng.
          </p>
          {draft.unassigned.map((text, i) => (
            <div key={i} className="border-line bg-field mt-2 border p-3">
              {attaching === i ? (
                <PassageForm
                  initial={{ passage: text, from: 1, to: 1 }}
                  questionCount={questions.length}
                  onCancel={() => setAttaching(null)}
                  onSave={(value) => attach(i, value)}
                />
              ) : (
                <>
                  <p className="max-h-60 overflow-auto break-words whitespace-pre-line">
                    <RichText text={text} />
                  </p>
                  {questions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setAttaching(i)}
                      className="btn btn-outline mt-2 h-8 px-2.5 text-xs"
                    >
                      In kèm câu hỏi
                    </button>
                  )}
                </>
              )}
            </div>
          ))}
        </details>
      )}

      <datalist id={CHAPTER_LIST_ID}>
        {chaptersOf(questions).map((chapter) => chapter && <option key={chapter} value={chapter} />)}
      </datalist>

      <div ref={list} className="space-y-3">
        {visible.map(({ question, number }, i) => {
          const { groupId } = question;
          const opensGroup = groupId !== null && visible[i - 1]?.question.groupId !== groupId;
          const passage = opensGroup ? passageOf(groupId) : null;
          return (
            <Fragment key={question.id}>
              {passage && (
                <PassageCard
                  value={passage}
                  questionCount={questions.length}
                  onSave={(value) => dispatch({ type: "draft", update: (d) => setGroup(d, { id: groupId, ...value }) })}
                  onRemove={() => dispatch({ type: "draft", update: (d) => removeGroup(d, groupId!) })}
                />
              )}
              <QuestionCard question={question} number={number} dispatch={dispatch} onRemove={remove} />
            </Fragment>
          );
        })}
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

      {picking && <PickDialog draft={draft} onPick={applyPick} onClose={() => setPicking(false)} />}
      {keyOpen && <AnswerKeyDialog questions={questions} onApply={applyKey} onClose={() => setKeyOpen(false)} />}
    </div>
  );
}
