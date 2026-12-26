import { Dialog } from "@/components/ui/dialog";
import type { Account } from "@/hooks/use-auth";

const FEATURES = [
  ["Đọc đề scan, ảnh chụp", "cho những file mà bộ đọc hiện tại không nhận được"],
  ["Tạo câu tương tự", "từ một câu có sẵn trong đề"],
  ["Viết lời giải chi tiết", "cho từng câu"],
] as const;

interface AiDialogProps {
  account: Account | null | undefined;
  onLogin: () => void;
  onClose: () => void;
}

export function AiDialog({ account, onLogin, onClose }: AiDialogProps) {
  return (
    <Dialog title="Tính năng AI" description="Sắp có, sẽ tính theo credit" onClose={onClose}>
      <ul className="space-y-2.5 text-sm">
        {FEATURES.map(([name, detail]) => (
          <li key={name} className="border-line border p-3">
            <strong>{name}</strong> <span className="text-muted">{detail}</span>
          </li>
        ))}
      </ul>
      {account ? (
        <p className="border-brand-200 bg-brand-50 mt-4 border p-3 text-sm">
          Bạn đang đăng nhập bằng <strong className="break-all">{account.email}</strong>. Tài khoản này sẽ dùng được AI
          khi tính năng mở.
        </p>
      ) : (
        <button type="button" onClick={onLogin} className="btn btn-primary mt-4 h-11 w-full text-sm">
          Đăng nhập để đăng ký dùng AI
        </button>
      )}
      <p className="text-muted mt-4 text-sm">
        Đọc file Word, PDF có chữ, trộn đề và in đề không dùng AI nên không tốn credit.
      </p>
    </Dialog>
  );
}
