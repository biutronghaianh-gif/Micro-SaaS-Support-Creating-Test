import { Fragment } from "react";
import { RichText } from "@/components/ui/rich-text";
import { letterOf } from "@/lib/exam/draft";
import type { PrintedQuestion } from "@/lib/exam/batch";
import { plainText } from "@/lib/rich-text";

export interface SheetHeader {
  school: string;
  title: string;
  durationMinutes: number;
}

// Đáp án ngắn thì xếp nhiều cột cho đỡ tốn giấy.
function columns(options: readonly string[]): string {
  const longest = Math.max(...options.map((o) => (o.includes("\n") ? Infinity : plainText(o).length)));
  if (longest <= 16) return "grid-cols-2 sm:grid-cols-4 print:grid-cols-4";
  if (longest <= 40) return "sm:grid-cols-2 print:grid-cols-2";
  return "";
}

interface ExamSheetProps {
  header: SheetHeader;
  code: string;
  questions: readonly PrintedQuestion[];
}

export function ExamSheet({ header, code, questions }: ExamSheetProps) {
  return (
    <article
      aria-label={`Mã đề ${code}`}
      style={{ page: `code-${code}` }}
      className="text-ink text-sm leading-relaxed print:text-[11pt] print:leading-normal"
    >
      {/* Ghi mã đề ở chân từng trang để các tờ rời không bị lẫn. Mỗi mã có bộ đếm trang riêng, bắt đầu từ 1. */}
      <style>{`@page code-${code} { counter-increment: sheet-${code}; @bottom-center { content: "Mã đề ${code} · Trang " counter(sheet-${code}); } }`}</style>
      <header className="border-brand-900 mb-5 flex items-start justify-between gap-4 border-b-2 pb-4">
        <div className="min-w-0">
          {header.school && <div className="text-brand-800 text-xs font-bold uppercase">{header.school}</div>}
          <h2 className="mt-1 text-lg font-bold sm:text-xl">{header.title || "Đề trắc nghiệm"}</h2>
          <p className="text-muted mt-1 text-xs">
            Thời gian làm bài: <strong className="text-ink">{header.durationMinutes}</strong> phút (không kể thời gian
            phát đề)
          </p>
        </div>
        <div className="border-brand-900 shrink-0 border-2 px-4 py-2 text-center">
          <div className="text-brand-800 text-[10px] font-bold uppercase">Mã đề</div>
          <div className="mt-1 font-mono text-2xl leading-none font-bold">{code}</div>
        </div>
      </header>

      <div className="border-line mb-5 grid gap-3 border p-3 text-xs sm:grid-cols-[2fr_1fr] print:grid-cols-[2fr_1fr]">
        {["Họ và tên:", "Lớp / SBD:"].map((label) => (
          <div key={label} className="flex items-end gap-1.5">
            {label} <span className="border-muted flex-1 border-b border-dotted" />
          </div>
        ))}
      </div>

      <ol className="space-y-4 print:space-y-3">
        {questions.map((q, i) => (
          <Fragment key={q.id}>
            {q.passage && (
              <li className="break-words whitespace-pre-line print:break-after-avoid">
                <RichText text={q.passage} />
              </li>
            )}
            <li className="break-inside-avoid">
              <p className="font-medium break-words whitespace-pre-line">
                <strong>Câu {i + 1}:</strong> <RichText text={q.content} />
              </p>
              <div className={`mt-1.5 grid gap-x-6 gap-y-1 pl-1 ${columns(q.options)}`}>
                {q.options.map((option, k) => (
                  <div key={k} className="flex min-w-0 items-start gap-1.5">
                    <strong>{letterOf(k)}.</strong>
                    <span className="min-w-0 break-words whitespace-pre-line"><RichText text={option} /></span>
                  </div>
                ))}
              </div>
            </li>
          </Fragment>
        ))}
      </ol>
      <p className="mt-8 text-center text-xs">——— HẾT ———</p>
    </article>
  );
}
