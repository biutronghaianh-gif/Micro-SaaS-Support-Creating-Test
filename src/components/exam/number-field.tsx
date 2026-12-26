"use client";

import { useState } from "react";

interface NumberFieldProps {
  id: string;
  min: number;
  max: number;
  value: number;
  onCommit: (value: number) => void;
}

// Cho gõ tự do, chỉ nhận giá trị khi rời ô, để xóa số cũ gõ số mới không bị chặn giữa chừng.
export function NumberField({ id, min, max, value, onCommit }: NumberFieldProps) {
  const [text, setText] = useState<string | null>(null);

  const commit = () => {
    if (text === null) return;
    const typed = Math.round(Number(text));
    setText(null);
    if (text.trim() === "" || !Number.isFinite(typed)) return;
    const next = Math.min(max, Math.max(min, typed));
    if (next !== value) onCommit(next);
  };

  return (
    <input
      id={id}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={text ?? value}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && commit()}
      className="field h-10 min-w-0"
    />
  );
}
