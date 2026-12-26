import katex from "katex";
import "katex/dist/katex.min.css";
import { useMemo } from "react";

// Chỉ nạp qua React.lazy trong rich-text.tsx, để đề không có công thức không phải tải KaTeX.
export default function Formula({ latex }: { latex: string }) {
  const html = useMemo(
    // KaTeX tự thoát ký tự HTML, và trust: false chặn các lệnh chèn liên kết hay HTML.
    () => katex.renderToString(`\\displaystyle ${latex}`, { throwOnError: false, strict: "ignore", trust: false }),
    [latex],
  );
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}
