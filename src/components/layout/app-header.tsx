import { CloudCheck, CloudUpload, FolderOpen, LogIn, Sparkles } from "lucide-react";
import type { Account } from "@/hooks/use-auth";
import type { Step } from "@/hooks/use-workspace";

const STEPS = [
  { step: 1, label: "Tải đề lên", short: "Tải lên" },
  { step: 2, label: "Duyệt câu hỏi", short: "Duyệt" },
  { step: 3, label: "Trộn & Xuất đề", short: "Trộn đề" },
] as const;

interface AppHeaderProps {
  step: Step;
  questionCount: number | null;
  onStep: (step: Step) => void;
  onOpenAi: () => void;
  account: Account | null | undefined;
  onOpenAccount: () => void;
  // null khi chưa có đề nào để lưu.
  saveState: "unsaved" | "saving" | "saved" | null;
  onSave: () => void;
}

const SAVE_LABELS = { unsaved: "Lưu đề", saving: "Đang lưu", saved: "Đã lưu" };

export function AppHeader(props: AppHeaderProps) {
  const { step, questionCount, onStep, onOpenAi, account, onOpenAccount, saveState, onSave } = props;
  return (
    <header className="border-line sticky top-0 z-30 border-b bg-white print:hidden">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-3 px-4 sm:px-6">
        <div className="flex h-16 items-center gap-3">
          <div className="bg-brand-700 flex size-9 items-center justify-center text-sm font-bold text-white">
            TĐ
          </div>
          <div className="leading-tight">
            <div className="text-[15px] font-bold tracking-tight">TrộnĐề.vn</div>
            <div className="text-muted text-[11px] font-medium">Hỗ trợ giáo viên</div>
          </div>
        </div>

        <nav
          aria-label="Quy trình tạo đề"
          className="border-line order-last -mx-4 grid w-[calc(100%+2rem)] grid-cols-3 border-t sm:-mx-6 sm:w-[calc(100%+3rem)] md:order-none md:mx-0 md:flex md:w-auto md:gap-4 md:border-0"
        >
          {STEPS.map((s) => (
            <button
              key={s.step}
              type="button"
              disabled={s.step !== 1 && questionCount === null}
              aria-current={s.step === step ? "step" : undefined}
              onClick={() => onStep(s.step)}
              className="text-muted aria-[current=step]:bg-brand-700 md:border-line enabled:hover:text-brand-900 md:enabled:hover:border-brand-600 md:aria-[current=step]:border-brand-700 flex h-11 items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 aria-[current=step]:text-white! md:h-10 md:gap-2 md:border md:px-4 md:text-sm"
            >
              <span className="font-mono text-xs opacity-80">0{s.step}</span>
              <span className="md:hidden">{s.short}</span>
              <span className="hidden md:inline">{s.label}</span>
              {s.step === 2 && questionCount !== null && (
                <span className="bg-brand-100 text-brand-800 px-1.5 py-0.5 text-[11px] font-bold">
                  {questionCount}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="flex gap-1.5">
          {saveState && (
            <button
              type="button"
              disabled={saveState !== "unsaved"}
              onClick={onSave}
              className="btn btn-primary h-9 px-2.5 text-xs"
            >
              {saveState === "saved" ? <CloudCheck className="size-4" /> : <CloudUpload className="size-4" />}
              {SAVE_LABELS[saveState]}
            </button>
          )}
          <button type="button" onClick={onOpenAi} aria-label="Tính năng AI" className="btn btn-soft h-9 px-2.5 text-xs">
            <Sparkles className="size-3.5" />
            <span className="hidden lg:inline">Tính năng AI</span>
          </button>
          {account !== undefined && (
            <button
              type="button"
              onClick={onOpenAccount}
              aria-label={account ? "Đề của tôi" : "Đăng nhập"}
              className="btn btn-outline h-9 px-2.5 text-xs"
            >
              {account ? <FolderOpen className="size-4" /> : <LogIn className="size-4" />}
              <span className={saveState ? "hidden lg:inline" : ""}>{account ? "Đề của tôi" : "Đăng nhập"}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
