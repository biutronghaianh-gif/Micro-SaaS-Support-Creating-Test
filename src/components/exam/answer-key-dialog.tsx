"use client";

import { FolderOpen } from "lucide-react";
import { useRef, useState } from "react";
import { Dialog } from "@/components/ui/dialog";
import { type AppliedKey, applyAnswerKey } from "@/lib/exam/draft";
import { ACCEPTED_FILES, fileErrorMessage, readFile } from "@/lib/exam/read-file";
import type { DraftQuestion } from "@/lib/exam/types";
import { readAnswers } from "@/lib/parser";

interface AnswerKeyDialogProps {
  questions: DraftQuestion[];
  onApply: (result: AppliedKey) => void;
  onClose: () => void;
}

export function AnswerKeyDialog({ questions, onApply, onClose }: AnswerKeyDialogProps) {
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);

  const apply = (source: string) => {
    const key = readAnswers(source);
    const result = applyAnswerKey(questions, key);
    if (result.applied > 0) onApply(result);
    else setError(key.warnings[0] ?? "Bảng đáp án không khớp với câu nào trong đề.");
  };

  const openFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setReading(true);
    try {
      apply((await readFile(file)).text);
    } catch (e) {
      setError(fileErrorMessage(e));
    } finally {
      setReading(false);
    }
  };

  return (
    <Dialog
      title="Nhập bảng đáp án"
      description="Ghép theo số câu đang hiện trên màn hình, và thay đáp án đã chọn trước đó."
      onClose={onClose}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          apply(text);
        }}
      >
        <label htmlFor="answer-key" className="mb-1.5 block text-sm font-bold">
          Dán bảng đáp án
        </label>
        <textarea
          id="answer-key"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="1.B 2.A 3.D 4.C"
          className="field bg-field! p-3!"
        />
        {error && (
          <p role="alert" className="border-warn-300 bg-warn-50 text-warn-800 mt-3 border p-3 text-sm">
            {error}
          </p>
        )}
        <div className="mt-4 flex flex-wrap justify-between gap-2">
          <button
            type="button"
            disabled={reading}
            onClick={() => input.current?.click()}
            className="btn btn-outline h-10 px-4 text-sm"
          >
            <FolderOpen className="text-brand-700 size-4" /> {reading ? "Đang đọc…" : "Chọn file đáp án"}
          </button>
          <button type="submit" disabled={text.trim() === ""} className="btn btn-primary h-10 px-5 text-sm">
            Ghép đáp án
          </button>
        </div>
        <input
          ref={input}
          type="file"
          accept={ACCEPTED_FILES}
          aria-label="Chọn file đáp án"
          className="hidden"
          onChange={(e) => {
            void openFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </form>
    </Dialog>
  );
}
