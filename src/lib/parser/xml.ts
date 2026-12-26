import { DOMParser, type Element, type Node } from "@xmldom/xmldom";

export function parseXml(xml: string): Element | undefined {
  return new DOMParser().parseFromString(xml, "text/xml").documentElement ?? undefined;
}

export function elements(parent: Node | undefined): Element[] {
  const result: Element[] = [];
  for (let node = parent?.firstChild ?? null; node; node = node.nextSibling) {
    if (node.nodeType === 1) result.push(node as Element);
  }
  return result;
}

export const children = (parent: Element | undefined, name: string): Element[] =>
  elements(parent).filter((e) => e.nodeName === name);

export const child = (parent: Element | undefined, name: string): Element | undefined =>
  elements(parent).find((e) => e.nodeName === name);

export const attribute = (element: Element | undefined, name: string): string | null =>
  element?.hasAttribute(name) ? element.getAttribute(name) : null;
