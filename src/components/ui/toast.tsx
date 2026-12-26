"use client";

import { useEffect } from "react";

export interface ToastMessage {
  text: string;
  undo?: () => void;
}

export function Toast({ message, onClose }: { message: ToastMessage | null; onClose: () => void }) {
  useEffect(() => {
    if (!message) return;
    // Có nút hoàn tác thì để lâu hơn cho kịp bấm.
    const timer = setTimeout(onClose, message.undo ? 8000 : 3500);
    return () => clearTimeout(timer);
  }, [message, onClose]);

  return (
    <div role="status" className="fixed inset-x-4 bottom-5 z-50 flex justify-end print:hidden">
      {message && (
        <div className="border-brand-600 bg-ink flex max-w-sm items-center gap-4 border-l-4 px-4 py-3 text-sm font-medium text-white shadow-lg">
          <span>{message.text}</span>
          {message.undo && (
            <button
              type="button"
              className="shrink-0 font-bold underline"
              onClick={() => {
                message.undo!();
                onClose();
              }}
            >
              Hoàn tác
            </button>
          )}
        </div>
      )}
    </div>
  );
}
