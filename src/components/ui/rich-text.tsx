import { Fragment, lazy, Suspense } from "react";
import { parseRichText, type RichNode } from "@/lib/rich-text";
import { ExamImage } from "./exam-image";

const Formula = lazy(() => import("./formula"));

function render(nodes: readonly RichNode[]) {
  return nodes.map((node, i) => {
    if (typeof node === "string") return <Fragment key={i}>{node}</Fragment>;
    if (node.tag === "image") return <ExamImage key={i} id={node.id} width={node.width} height={node.height} />;
    if (node.tag === "math") {
      return (
        <Suspense key={i} fallback={node.latex}>
          <Formula latex={node.latex} />
        </Suspense>
      );
    }
    const Tag = node.tag;
    return (
      <Tag key={i} className={Tag === "u" ? "underline underline-offset-2" : undefined}>
        {render(node.children)}
      </Tag>
    );
  });
}

export function RichText({ text }: { text: string }) {
  return <>{render(parseRichText(text))}</>;
}
