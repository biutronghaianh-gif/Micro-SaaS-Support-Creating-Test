"use client";

import { ArrowRight, BookOpen, ClipboardPaste, Cpu, FileUp, FolderOpen, Lock, Printer, ShieldCheck } from "lucide-react";
import { useRef, useState } from "react";
import { draftFromParsed } from "@/lib/exam/draft";
import { ACCEPTED_FILES, fileErrorMessage, FREE_FILE_MB, MAX_FILE_MB, needsLogin, readFile } from "@/lib/exam/read-file";
import { SAMPLES } from "@/lib/exam/samples";
import type { ExamDraft } from "@/lib/exam/types";
import { parseExam } from "@/lib/parser";

const SAMPLE_ICONS = { english: BookOpen, informatics: Cpu };

const FEATURES = [
  {
    icon: ShieldCheck,
    title: "Trộn bằng thuật toán",
    text: "Mỗi bộ mã đề có một mã trộn (seed). Cùng đề và cùng seed luôn ra đúng bộ mã đó.",
  },
  {
    icon: Lock,
    title: "Tự ghim đáp án cố định",
    text: "Nhận ra “Cả A và B đều đúng”, “Tất cả các đáp án trên” để không đảo vị trí.",
  },
  {
    icon: Printer,
    title: "In A4 và bảng đáp án",
    text: "In mọi mã đề một lần, kèm bảng đáp án để chấm nhanh hoặc mở bằng Excel.",
  },
];

interface UploadStepProps {
  draft: ExamDraft | null;
  onLoad: (draft: ExamDraft) => void;
  onContinue: () => void;
  // Chạy then ngay nếu đã đăng nhập, không thì hỏi đăng nhập trước.
  requireLogin: (reason: string, then: () => void) => void;
}

export function UploadStep({ draft, onLoad, onContinue, requireLogin }: UploadStepProps) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState("");

  const parse = (source: string, warnings: string[] = [], title = "") => {
    const parsed = draftFromParsed(parseExam(source, { warnings }), title);
    if (parsed.questions.length === 0) {
      setError("Không tìm thấy câu hỏi nào. Mỗi câu cần bắt đầu bằng “Câu 1:” hoặc “1.”, đáp án bằng “A.”, “B.”.");
    } else onLoad(parsed);
  };

  const openFile = (file: File | undefined) => {
    if (!file || reading) return;
    setError(null);
    if (needsLogin(file)) requireLogin(`File trên ${FREE_FILE_MB}MB cần đăng nhập để đọc.`, () => void read(file));
    else void read(file);
  };

  const read = async (file: File) => {
    setReading(file.name);
    try {
      const { text: content, warnings } = await readFile(file);
      parse(content, warnings, file.name.replace(/\.[^.]+$/, ""));
    } catch (e) {
      setError(fileErrorMessage(e));
    } finally {
      setReading(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <div className="eyebrow bg-brand-100 mb-2.5 inline-block px-2.5 py-1">Bước 1 / 3</div>
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Tải đề trắc nghiệm gốc</h1>
      <p className="text-muted mt-1 mb-6 text-sm">
        Nhận file <strong className="text-ink">Word</strong>, <strong className="text-ink">PDF</strong> hoặc
        chữ dán. Đáp án đúng được nhận từ chỗ tô màu, dấu * hoặc bảng đáp án cuối đề.
      </p>

      {draft && (
        <div className="panel border-brand-200! bg-brand-50! mb-4 flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="min-w-0 text-sm">
            Đề đang làm dở: <strong>{draft.title || "Chưa đặt tên"}</strong> ({draft.questions.length} câu)
          </p>
          <button type="button" onClick={onContinue} className="btn btn-primary h-10 px-4 text-sm">
            Làm tiếp <ArrowRight className="size-4" />
          </button>
        </div>
      )}

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          openFile(e.dataTransfer.files[0]);
        }}
        className={`rounded-dropzone border-2 border-dashed px-6 py-12 text-center transition-colors sm:py-16 ${
          dragging ? "border-brand-800 bg-brand-100" : "border-brand-600 bg-white"
        }`}
      >
        <div className="border-brand-200 bg-brand-50 mx-auto mb-5 flex size-16 items-center justify-center border">
          <FileUp className="text-brand-700 size-8" />
        </div>
        <h2 className="text-lg font-bold sm:text-xl">Kéo thả file đề vào đây để bắt đầu</h2>
        <p className="text-muted mx-auto mt-1.5 max-w-md text-sm">
          Word (.docx), PDF có chữ hoặc .txt, tới {FREE_FILE_MB}MB, đăng nhập để tải tới {MAX_FILE_MB}MB. Đề có hình, công thức, gạch chân nên dùng Word. Chưa đọc được bản scan và ảnh chụp.
        </p>
        <div className="mt-7 flex flex-col justify-center gap-3 sm:flex-row">
          <button
            type="button"
            disabled={reading !== null}
            onClick={() => input.current?.click()}
            className="btn btn-primary h-11 px-6 text-sm"
          >
            <FolderOpen className="size-4" /> Chọn file từ máy
          </button>
          <button
            type="button"
            aria-expanded={pasting}
            onClick={() => setPasting(!pasting)}
            className="btn btn-outline h-11 px-6 text-sm"
          >
            <ClipboardPaste className="text-brand-700 size-4" /> Dán nội dung đề
          </button>
        </div>
        <input
          ref={input}
          type="file"
          accept={ACCEPTED_FILES}
          aria-label="Chọn file đề"
          className="hidden"
          onChange={(e) => {
            openFile(e.target.files?.[0]);
            // Để chọn lại đúng file đó vẫn chạy.
            e.target.value = "";
          }}
        />
        <div aria-live="polite">
          {reading && (
            <p className="border-brand-200 bg-brand-50 mx-auto mt-7 max-w-lg truncate border p-3 text-sm font-medium">
              Đang đọc {reading}…
            </p>
          )}
          {error && (
            <p className="border-warn-300 bg-warn-50 text-warn-800 mx-auto mt-7 max-w-lg border p-3 text-left text-sm">
              {error}
            </p>
          )}
        </div>
      </div>

      {pasting && (
        <form
          className="panel mt-4 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            parse(text);
          }}
        >
          <label htmlFor="paste" className="mb-2 block text-sm font-bold">
            Dán nội dung đề trắc nghiệm
          </label>
          <textarea
            id="paste"
            rows={8}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="field bg-field! p-3!"
            placeholder={"Câu 1: Thủ đô của Việt Nam là gì?\nA. Hải Phòng\n*B. Hà Nội\nC. Đà Nẵng\nD. Cần Thơ"}
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted text-xs">
              Đánh dấu * trước đáp án đúng, hoặc thêm bảng <code className="bg-brand-50">1.B 2.A 3.D</code> ở cuối.
              Màu tô, hình, công thức, gạch chân và số mũ sẽ mất khi dán, đề có các phần này nên tải file Word.
            </p>
            <button type="submit" disabled={text.trim() === ""} className="btn btn-primary h-10 px-5 text-sm">
              Đọc đề
            </button>
          </div>
        </form>
      )}

      <div className="panel mt-6 flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
        <div>
          <h2 className="text-sm font-bold">Dùng thử với đề mẫu</h2>
          <p className="text-muted mt-0.5 text-xs">Xem ngay bước duyệt câu và trộn mã đề.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {SAMPLES.map(({ id, label, text: sample }) => {
            const Icon = SAMPLE_ICONS[id];
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setError(null);
                  parse(sample);
                }}
                className="btn btn-outline h-10 px-3.5 text-xs"
              >
                <Icon className="text-brand-700 size-3.5" /> {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {FEATURES.map(({ icon: Icon, title, text: detail }) => (
          <div key={title} className="panel p-4">
            <h3 className="text-brand-700 flex items-center gap-2 text-sm font-bold">
              <Icon className="size-4 shrink-0" /> {title}
            </h3>
            <p className="text-muted mt-1.5 text-xs leading-relaxed">{detail}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
