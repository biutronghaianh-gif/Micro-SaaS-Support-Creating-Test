import type { Element } from "@xmldom/xmldom";
import { FORMULA_TEXT, IMAGE_TEXT, imageTag, mathTag } from "@/lib/rich-text";
import { mathtypeToLatex } from "./mathtype";
import { ommlToLatex } from "./omml";
import type { FileImage } from "./types";
import { attribute, child, children, elements } from "./xml";

// Đọc hình và công thức trong file Word, trả về thẻ ghi vào nội dung câu.

const EMU_PER_PX = 9525;
// Bề rộng phần in của trang A4. Hình to hơn thì thu lại cho vừa.
const MAX_WIDTH = 680;
const NO_CROP = { left: 0, top: 0, right: 0, bottom: 0 };

function sniffType(bytes: Uint8Array): string | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (ascii(0, 4) === "GIF8") return "image/gif";
  if (ascii(0, 2) === "BM") return "image/bmp";
  return ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP" ? "image/webp" : null;
}

// Mã băm 64 bit của nội dung hình, để cùng một hình luôn có cùng id. Không dùng cho bảo mật.
function hash(bytes: Uint8Array, edits: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  const add = (value: number) => {
    a = Math.imul(a ^ value, 2654435761);
    b = Math.imul(b ^ value, 1597334677);
    a = (a << 13) | (a >>> 19);
    b = (b << 17) | (b >>> 15);
  };
  for (const value of bytes) add(value);
  for (const c of edits) add(c.charCodeAt(0));
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return [a, b].map((n) => (n >>> 0).toString(16).padStart(8, "0")).join("");
}

function descendants(element: Element, name: string): Element[] {
  return elements(element).flatMap((e) => [...(e.nodeName === name ? [e] : []), ...descendants(e, name)]);
}

export interface MediaTag {
  text: string;
  // Hình đặt tự do trên trang, chỗ neo trong đoạn không phải chỗ hình hiện ra.
  floating: boolean;
}

type Shape = Pick<FileImage, "width" | "height" | "crop" | "turns" | "flipX" | "flipY">;

const PX_PER_UNIT: Record<string, number> = { pt: 96 / 72, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, pc: 16, px: 1 };

// Kích thước trong style của hình kiểu cũ: "width:120pt;height:1in".
function styleLength(style: string, name: string): number {
  const match = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([\\d.]+)\\s*(pt|in|cm|mm|pc|px)?`, "i").exec(style);
  return match ? Number(match[1]) * PX_PER_UNIT[match[2]?.toLowerCase() ?? "px"]! : 0;
}

export class MediaReader {
  readonly images = new Map<string, FileImage>();

  // open trả về nội dung file mà mã liên kết (rId) trỏ tới.
  constructor(private readonly open: (id: string | null) => Uint8Array | undefined) {}

  private add(id: string | null, shape: Shape): string {
    const bytes = this.open(id);
    const type = bytes && sniffType(bytes);
    if (!bytes || !type || shape.width < 1 || shape.height < 1) return IMAGE_TEXT;
    const { crop, turns, flipX, flipY } = shape;
    const key = hash(bytes, JSON.stringify([crop, turns, flipX, flipY]));
    // Xoay 90 độ thì chiều rộng và cao khi in đổi chỗ cho nhau.
    const [w, h] = turns % 2 === 1 ? [shape.height, shape.width] : [shape.width, shape.height];
    const scale = Math.min(1, MAX_WIDTH / w);
    const [width, height] = [w, h].map((n) => Math.min(9999, Math.max(1, Math.round(n * scale)))) as [number, number];
    this.images.set(key, { ...shape, id: key, bytes, type, width, height });
    return imageTag(key, width, height);
  }

  drawing(element: Element): MediaTag {
    const frame = child(element, "wp:inline") ?? child(element, "wp:anchor");
    const floating = frame?.nodeName === "wp:anchor";
    const picture = child(child(child(frame, "a:graphic"), "a:graphicData"), "pic:pic");
    // Hình ghép từ nhiều nét vẽ, biểu đồ hay hộp chữ thì trong file không có sẵn ảnh.
    if (!picture) return { text: IMAGE_TEXT, floating };
    const fill = child(picture, "pic:blipFill");
    const transform = child(child(picture, "pic:spPr"), "a:xfrm");
    const own = child(transform, "a:ext");
    const extent = child(frame, "wp:extent");
    const size = (name: string) => Number(attribute(own, name) ?? attribute(extent, name) ?? 0) / EMU_PER_PX;
    const source = child(fill, "a:srcRect");
    // Số âm là thêm lề trắng, bỏ qua.
    const cut = (name: string) => Math.max(0, Number(attribute(source, name) ?? 0) / 100_000);
    const crop = { left: cut("l"), top: cut("t"), right: cut("r"), bottom: cut("b") };
    const isValid = crop.left + crop.right < 1 && crop.top + crop.bottom < 1;
    const text = this.add(attribute(child(fill, "a:blip"), "r:embed"), {
      width: size("cx"),
      height: size("cy"),
      crop: isValid ? crop : NO_CROP,
      turns: ((Math.round(Number(attribute(transform, "rot") ?? 0) / 5_400_000) % 4) + 4) % 4,
      flipX: attribute(transform, "flipH") === "1",
      flipY: attribute(transform, "flipV") === "1",
    });
    return { text, floating };
  }

  // Hình kiểu Word 2003 trở về trước, và hình xem trước của đối tượng nhúng.
  legacy(element: Element): MediaTag {
    const shapes = descendants(element, "v:shape").filter((s) => child(s, "v:imagedata"));
    const shape = shapes[0];
    if (!shape || shapes.length > 1 || child(element, "v:group")) return { text: IMAGE_TEXT, floating: false };
    const style = attribute(shape, "style") ?? "";
    const text = this.add(attribute(child(shape, "v:imagedata"), "r:id"), {
      width: styleLength(style, "width"),
      height: styleLength(style, "height"),
      crop: NO_CROP,
      turns: 0,
      flipX: false,
      flipY: false,
    });
    return { text, floating: /position\s*:\s*absolute/i.test(style) };
  }

  object(element: Element): MediaTag {
    const ole = descendants(element, "o:OLEObject")[0];
    if (!/^Equation/i.test(attribute(ole, "ProgID") ?? "")) return this.legacy(element);
    const bytes = this.open(attribute(ole, "r:id"));
    const latex = bytes && mathtypeToLatex(bytes);
    if (latex) return { text: mathTag(latex), floating: false };
    const preview = this.legacy(element).text;
    return { text: preview === IMAGE_TEXT ? FORMULA_TEXT : preview, floating: false };
  }

  equation(element: Element): MediaTag {
    const latex = ommlToLatex(element);
    return { text: latex === "" ? "" : mathTag(latex), floating: false };
  }

  // Word ghi hình mới trong mc:Choice, kèm bản thay thế kiểu cũ trong mc:Fallback.
  alternate(element: Element): MediaTag {
    const choices = [...children(element, "mc:Choice"), ...children(element, "mc:Fallback")];
    let first: MediaTag | null = null;
    for (const choice of choices) {
      for (const e of elements(choice)) {
        const tag = e.nodeName === "w:drawing" ? this.drawing(e) : e.nodeName === "w:pict" ? this.legacy(e) : null;
        if (tag && tag.text !== IMAGE_TEXT) return tag;
        first ??= tag;
      }
    }
    return first ?? { text: IMAGE_TEXT, floating: false };
  }
}
