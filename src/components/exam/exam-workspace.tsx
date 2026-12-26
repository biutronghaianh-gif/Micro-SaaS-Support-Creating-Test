"use client";

import { useCallback, useState } from "react";
import { AppHeader } from "@/components/layout/app-header";
import { Toast, type ToastMessage } from "@/components/ui/toast";
import { type Step, useWorkspace } from "@/hooks/use-workspace";
import { chosenQuestions } from "@/lib/exam/draft";
import type { ExamDraft } from "@/lib/exam/types";
import { AiDialog } from "./ai-dialog";
import { ReviewStep } from "./review-step";
import { ShuffleStep } from "./shuffle-step";
import { UploadStep } from "./upload-step";

export function ExamWorkspace() {
  const { state, dispatch, loaded, saved } = useWorkspace();
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const closeToast = useCallback(() => setToast(null), []);

  const go = (step: Step) => {
    closeToast();
    dispatch({ type: "go", step });
    window.scrollTo({ top: 0 });
  };

  const load = (draft: ExamDraft) => {
    dispatch({ type: "load", draft });
    window.scrollTo({ top: 0 });
    setToast({
      text: `Đã đọc được ${draft.questions.length} câu hỏi.`,
      undo: state.draft
        ? () => dispatch({ type: "restore", workspace: { ...state, step: 1 } })
        : undefined,
    });
  };

  const { draft } = state;
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        step={state.step}
        questionCount={draft && chosenQuestions(draft).length}
        onStep={go}
        onOpenAi={() => setAiOpen(true)}
      />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 print:max-w-none print:p-0">
        {!loaded ? null : state.step === 1 || !draft ? (
          <UploadStep draft={draft} onLoad={load} onContinue={() => go(2)} />
        ) : state.step === 2 ? (
          <ReviewStep draft={draft} dispatch={dispatch} onStep={go} onToast={setToast} />
        ) : (
          <ShuffleStep draft={draft} state={state} dispatch={dispatch} onStep={go} onToast={setToast} />
        )}
      </main>
      <footer className="border-line text-muted border-t bg-white print:hidden">
        <div className="mx-auto max-w-7xl px-4 py-4 text-xs sm:px-6">
          {saved
            ? "Đề được đọc và tự lưu ngay trong trình duyệt này, không gửi lên máy chủ."
            : "Trình duyệt không cho lưu, đề sẽ mất khi đóng trang. Hãy in hoặc tải đáp án trước khi đóng."}
        </div>
      </footer>
      <Toast message={toast} onClose={closeToast} />
      {aiOpen && <AiDialog onClose={() => setAiOpen(false)} />}
    </div>
  );
}
