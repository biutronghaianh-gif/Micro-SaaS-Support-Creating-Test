"use client";

import { BookText, Pencil } from "lucide-react";
import { useId, useState } from "react";
import { RichText } from "@/components/ui/rich-text";
import { NumberField } from "./number-field";

export interface PassageValue {
  passage: string;
  from: number;
  to: number;
}

interface PassageFormProps {
  initial: PassageValue;
  questionCount: number;
  onSave: (value: PassageValue) => void;
  onCancel: () => void;
}

export function PassageForm({ initial, questionCount, onSave, onCancel }: PassageFormProps) {
  const [value, setValue] = useState(initial);
  const { passage, from, to } = value;
  const id = useId();
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        // Nút Lưu bấm khi ô số còn đang gõ thì ô đã tự chốt số lúc mất con trỏ.
        onSave({ passage, from: Math.min(from, to), to: Math.max(from, to) });
      }}
    >
      <textarea
        aria-label="Nội dung đoạn dùng chung"
        rows={5}
        value={passage}
        onChange={(e) => setValue({ ...value, passage: e.target.value })}
        className="field bg-field! field-sizing-content max-h-96 p-2.5!"
      />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor={`${id}-from`}>In một lần, trước câu</label>
        <div className="w-16">
          <NumberField
            id={`${id}-from`}
            min={1}
            max={questionCount}
            value={from}
            onCommit={(next) => setValue((v) => ({ ...v, from: next }))}
          />
        </div>
        <label htmlFor={`${id}-to`}>đến câu</label>
        <div className="w-16">
          <NumberField
            id={`${id}-to`}
            min={1}
            max={questionCount}
            value={to}
            onCommit={(next) => setValue((v) => ({ ...v, to: next }))}
          />
        </div>
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={onCancel} className="btn btn-outline h-9 px-3 text-xs">
            Hủy
          </button>
          <button type="submit" disabled={passage.trim() === ""} className="btn btn-primary h-9 px-4 text-xs">
            Lưu
          </button>
        </div>
      </div>
    </form>
  );
}

interface PassageCardProps {
  value: PassageValue;
  questionCount: number;
  onSave: (value: PassageValue) => void;
  onRemove: () => void;
}

export function PassageCard({ value, questionCount, onSave, onRemove }: PassageCardProps) {
  const [editing, setEditing] = useState(false);
  const { passage, from, to } = value;
  return (
    <section
      aria-label={`Đoạn dùng chung cho câu ${from} đến ${to}`}
      className="border-brand-200 bg-brand-50 border p-4 text-sm sm:px-5"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-brand-800 flex items-center gap-2 text-xs font-bold">
          <BookText className="size-4" />
          {from === to ? `In kèm câu ${from}` : `In chung cho câu ${from} đến ${to}`}
        </h2>
        {!editing && (
          <div className="flex gap-2">
            <button type="button" onClick={() => setEditing(true)} className="btn btn-outline h-8 px-2.5 text-xs">
              <Pencil className="size-3.5" /> Sửa
            </button>
            <button type="button" onClick={onRemove} className="btn btn-outline h-8 px-2.5 text-xs">
              Bỏ, không in
            </button>
          </div>
        )}
      </div>
      {editing ? (
        <PassageForm
          initial={value}
          questionCount={questionCount}
          onCancel={() => setEditing(false)}
          onSave={(next) => {
            setEditing(false);
            onSave(next);
          }}
        />
      ) : (
        <p className="max-h-60 overflow-auto break-words whitespace-pre-line">
          <RichText text={passage} />
        </p>
      )}
    </section>
  );
}
