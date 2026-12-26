"use client";

import { useCallback, useEffect, useState } from "react";
import { LoginDialog } from "@/components/account/login-dialog";
import { MyExamsDialog } from "@/components/account/my-exams-dialog";
import { AppHeader } from "@/components/layout/app-header";
import { Dialog } from "@/components/ui/dialog";
import { Toast, type ToastMessage } from "@/components/ui/toast";
import { type Account, useAuth } from "@/hooks/use-auth";
import { type Step, useWorkspace } from "@/hooks/use-workspace";
import { ExamConflictError, loadExam, saveExam } from "@/lib/exam/cloud";
import { chosenQuestions } from "@/lib/exam/draft";
import type { ExamDraft } from "@/lib/exam/types";
import { AiDialog } from "./ai-dialog";
import { ReviewStep } from "./review-step";
import { ShuffleStep } from "./shuffle-step";
import { UploadStep } from "./upload-step";

interface LoginRequest {
  reason: string;
  then?: (account: Account) => void;
}

export function ExamWorkspace() {
  const { account, failed } = useAuth();
  const [login, setLogin] = useState<LoginRequest | null>(null);
  const [examsOpen, setExamsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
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

  const requireLogin = (reason: string, then: (account: Account) => void) => {
    if (account) then(account);
    else setLogin({ reason, then });
  };

  // Đăng nhập xong, kể cả bằng link mở ở thẻ khác, thì làm tiếp việc đang chờ.
  useEffect(() => {
    if (!account || !login) return;
    setLogin(null);
    login.then?.(account);
  }, [account, login]);

  useEffect(() => {
    if (failed) setToast({ text: "Chưa đăng nhập được. Link có thể đã hết hạn hoặc mở ở trình duyệt khác." });
  }, [failed]);

  const save = async (ownerId: string, target: { examId: string; updatedAt: string | null }) => {
    const { draft, batch } = state;
    if (!draft || saving) return;
    const from = state.saved.examId;
    setSaving(true);
    setConflict(false);
    try {
      const updatedAt = await saveExam(ownerId, target.examId, { updatedAt: target.updatedAt, draft, batch });
      dispatch({ type: "saved", from, examId: target.examId, updatedAt, draft, batch });
      setToast({ text: "Đã lưu đề vào tài khoản." });
    } catch (error) {
      if (error instanceof ExamConflictError) setConflict(true);
      else setToast({ text: "Chưa lưu được. Đề vẫn còn trong trình duyệt này, hãy kiểm tra mạng rồi thử lại." });
    } finally {
      setSaving(false);
    }
  };

  const openSaved = async (examId: string) => {
    if (!account) return false;
    const exam = await loadExam(account.id, examId).catch(() => null);
    if (!exam) return false;
    const previous = state;
    dispatch({ type: "open", examId, exam });
    window.scrollTo({ top: 0 });
    setToast({
      text: `Đã mở “${exam.draft.title || "Chưa đặt tên"}”.`,
      undo:
        previous.draft && previous.saved.dirty
          ? () => dispatch({ type: "restore", workspace: previous })
          : undefined,
    });
    return true;
  };

  const { draft } = state;
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader
        step={state.step}
        questionCount={draft && chosenQuestions(draft).length}
        onStep={go}
        onOpenAi={() => setAiOpen(true)}
        account={account}
        onOpenAccount={() => (account ? setExamsOpen(true) : setLogin({ reason: "Để lưu đề và mở lại trên máy khác" }))}
        saveState={!draft || state.step === 1 ? null : saving ? "saving" : state.saved.dirty ? "unsaved" : "saved"}
        onSave={() => requireLogin("Cần đăng nhập để lưu đề vào tài khoản.", (owner) => void save(owner.id, state.saved))}
      />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 print:max-w-none print:p-0">
        {!loaded ? null : state.step === 1 || !draft ? (
          <UploadStep draft={draft} onLoad={load} onContinue={() => go(2)} requireLogin={requireLogin} />
        ) : state.step === 2 ? (
          <ReviewStep draft={draft} dispatch={dispatch} onStep={go} onToast={setToast} />
        ) : (
          <ShuffleStep draft={draft} state={state} dispatch={dispatch} onStep={go} onToast={setToast} />
        )}
      </main>
      <footer className="border-line text-muted border-t bg-white print:hidden">
        <div className="mx-auto max-w-7xl px-4 py-4 text-xs sm:px-6">
          {saved
            ? "Đề được đọc và tự lưu ngay trong trình duyệt này. Chỉ khi bấm “Lưu đề” thì đề mới được gửi lên tài khoản của bạn."
            : "Trình duyệt không cho lưu, đề sẽ mất khi đóng trang. Hãy in hoặc tải đáp án trước khi đóng."}
        </div>
      </footer>
      <Toast message={toast} onClose={closeToast} />
      {aiOpen && (
        <AiDialog
          account={account}
          onLogin={() => {
            setAiOpen(false);
            setLogin({ reason: "Cần đăng nhập để đăng ký dùng AI.", then: () => setAiOpen(true) });
          }}
          onClose={() => setAiOpen(false)}
        />
      )}
      {login && <LoginDialog reason={login.reason} onClose={() => setLogin(null)} />}
      {examsOpen && account && (
        <MyExamsDialog account={account} onOpen={openSaved} onClose={() => setExamsOpen(false)} />
      )}
      {conflict && (
        <Dialog title="Chưa lưu được đề này" onClose={() => setConflict(false)}>
          <p className="text-sm">
            Bản trên tài khoản đã được sửa hoặc xóa ở nơi khác, hoặc thuộc về một tài khoản khác. Để không ghi đè, hãy
            lưu đề đang mở thành một đề mới.
          </p>
          <button
            type="button"
            onClick={() => account && void save(account.id, { examId: crypto.randomUUID(), updatedAt: null })}
            className="btn btn-primary mt-4 h-11 w-full text-sm"
          >
            Lưu thành đề mới
          </button>
        </Dialog>
      )}
    </div>
  );
}
