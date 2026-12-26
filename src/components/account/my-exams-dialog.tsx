"use client";

import { LogOut, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import type { Account } from "@/hooks/use-auth";
import { supabase } from "@/lib/auth/client";
import { type ExamSummary, listExams, setExamDeleted } from "@/lib/exam/cloud";

const dateFormat = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });

interface MyExamsDialogProps {
  account: Account;
  // Trả về false khi không mở được đề.
  onOpen: (id: string) => Promise<boolean>;
  onClose: () => void;
}

export function MyExamsDialog({ account, onOpen, onClose }: MyExamsDialogProps) {
  const [exams, setExams] = useState<ExamSummary[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<ExamSummary | null>(null);

  const refresh = useCallback(async () => {
    try {
      setExams(await listExams());
      setError(null);
    } catch {
      setError("Chưa tải được danh sách đề. Hãy kiểm tra mạng rồi thử lại.");
    }
  }, []);
  useEffect(() => void refresh(), [refresh]);

  const open = async (id: string) => {
    setBusy(true);
    const opened = await onOpen(id);
    setBusy(false);
    if (opened) onClose();
    else setError("Chưa mở được đề này. Hãy kiểm tra mạng rồi thử lại.");
  };

  const setDeleted = async (exam: ExamSummary, deleted: boolean) => {
    setBusy(true);
    try {
      await setExamDeleted(exam.id, deleted);
      setRemoved(deleted ? exam : null);
      await refresh();
    } catch {
      setError("Chưa thực hiện được. Hãy kiểm tra mạng rồi thử lại.");
    }
    setBusy(false);
  };

  return (
    <Dialog title="Đề của tôi" description={account.email} onClose={onClose}>
      {error && <p className="border-warn-300 bg-warn-50 text-warn-800 mb-3 border p-3 text-sm">{error}</p>}
      {removed && (
        <p className="border-line bg-field mb-3 flex items-center justify-between gap-3 border p-3 text-sm">
          <span className="min-w-0 truncate">Đã xóa “{removed.title || "Chưa đặt tên"}”.</span>
          <button
            type="button"
            disabled={busy}
            onClick={() => setDeleted(removed, false)}
            className="shrink-0 font-bold underline"
          >
            Hoàn tác
          </button>
        </p>
      )}
      {!exams && !error && <p className="text-muted text-sm">Đang tải…</p>}
      {exams?.length === 0 && (
        <p className="text-muted text-sm">Chưa có đề nào. Đọc một đề rồi bấm “Lưu đề” để cất vào tài khoản.</p>
      )}
      <ul className="max-h-[50vh] space-y-2 overflow-auto">
        {exams?.map((exam) => (
          <li key={exam.id} className="border-line flex items-stretch border">
            <button
              type="button"
              disabled={busy}
              onClick={() => open(exam.id)}
              className="hover:bg-brand-50 min-w-0 flex-1 p-3 text-left"
            >
              <span className="block truncate text-sm font-semibold">{exam.title || "Chưa đặt tên"}</span>
              <span className="text-muted text-xs">
                {exam.questionCount} câu, lưu lúc {dateFormat.format(new Date(exam.updatedAt))}
              </span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setDeleted(exam, true)}
              aria-label={`Xóa ${exam.title || "đề chưa đặt tên"}`}
              className="text-muted hover:bg-warn-50 hover:text-warn-800 px-3"
            >
              <Trash2 className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => {
          // Chỉ thoát ở trình duyệt này, các máy khác vẫn đăng nhập.
          void supabase.auth.signOut({ scope: "local" });
          onClose();
        }}
        className="btn btn-outline mt-4 h-10 w-full text-xs"
      >
        <LogOut className="size-4" /> Đăng xuất
      </button>
    </Dialog>
  );
}
