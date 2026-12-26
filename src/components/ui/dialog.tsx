"use client";

import { X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef } from "react";

interface DialogProps {
  title: string;
  description?: string;
  wide?: boolean;
  onClose: () => void;
  children: ReactNode;
}

// Chỉ render khi cần mở. Thẻ <dialog> lo sẵn phím Esc và giữ con trỏ bên trong.
export function Dialog({ title, description, wide = false, onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`border-brand-900 text-ink m-auto w-[calc(100%-2rem)] border-2 bg-white backdrop:bg-black/40 print:hidden ${wide ? "max-w-3xl" : "max-w-lg"}`}
    >
      <div className="p-5 sm:p-6">
        <div className="border-line mb-4 flex items-start justify-between gap-3 border-b pb-3">
          <div>
            <h2 id={titleId} className="font-bold">
              {title}
            </h2>
            {description && <p className="text-muted mt-0.5 text-xs">{description}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="btn btn-outline size-9 shrink-0">
            <X className="size-4" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
