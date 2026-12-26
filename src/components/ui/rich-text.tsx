import { Fragment } from "react";
import { parseRichText, type RichNode } from "@/lib/rich-text";

function render(nodes: readonly RichNode[]) {
  return nodes.map((node, i) => {
    if (typeof node === "string") return <Fragment key={i}>{node}</Fragment>;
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
