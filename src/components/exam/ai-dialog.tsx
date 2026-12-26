import { Dialog } from "@/components/ui/dialog";

const FEATURES = [
  ["Đọc đề scan, ảnh chụp", "cho những file mà bộ đọc hiện tại không nhận được"],
  ["Tạo câu tương tự", "từ một câu có sẵn trong đề"],
  ["Viết lời giải chi tiết", "cho từng câu"],
] as const;

export function AiDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Tính năng AI" description="Sắp có, sẽ tính theo credit" onClose={onClose}>
      <ul className="space-y-2.5 text-sm">
        {FEATURES.map(([name, detail]) => (
          <li key={name} className="border-line border p-3">
            <strong>{name}</strong> <span className="text-muted">{detail}</span>
          </li>
        ))}
      </ul>
      <p className="text-muted mt-4 text-sm">
        Đọc file Word, PDF có chữ, trộn đề và in đề không dùng AI nên không tốn credit.
      </p>
    </Dialog>
  );
}
