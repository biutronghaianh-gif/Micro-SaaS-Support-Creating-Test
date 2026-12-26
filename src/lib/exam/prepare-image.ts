import type { FileImage } from "@/lib/parser";
import type { StoredImage } from "./images";

// Đủ nét khi in khoảng 240 dpi. Ảnh chụp điện thoại thường lớn gấp nhiều lần mức này.
const PIXELS_PER_PX = 2.5;

// Cắt, xoay và thu nhỏ hình như trong Word. Hình không cần đổi thì giữ nguyên file gốc.
export async function prepareImage(image: FileImage): Promise<StoredImage> {
  const { id, bytes, type, width, height, crop, turns, flipX, flipY } = image;
  const original = new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(original);
  } catch {
    return { id, blob: original };
  }
  try {
    const source = {
      x: crop.left * bitmap.width,
      y: crop.top * bitmap.height,
      width: (1 - crop.left - crop.right) * bitmap.width,
      height: (1 - crop.top - crop.bottom) * bitmap.height,
    };
    const isTurned = turns % 2 === 1;
    const [w, h] = isTurned ? [height, width] : [width, height];
    const scale = Math.min(1, Math.max((w * PIXELS_PER_PX) / source.width, (h * PIXELS_PER_PX) / source.height));
    const isEdited = turns !== 0 || flipX || flipY || Object.values(crop).some((c) => c > 0);
    if (!isEdited && scale > 0.8) return { id, blob: original };

    const [drawn, tall] = [source.width, source.height].map((n) => Math.max(1, Math.round(n * scale))) as [number, number];
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = isTurned ? [tall, drawn] : [drawn, tall];
    const context = canvas.getContext("2d");
    if (!context) return { id, blob: original };
    context.imageSmoothingQuality = "high";
    context.translate(canvas.width / 2, canvas.height / 2);
    context.rotate((turns * Math.PI) / 2);
    context.scale(flipX ? -1 : 1, flipY ? -1 : 1);
    context.drawImage(bitmap, source.x, source.y, source.width, source.height, -drawn / 2, -tall / 2, drawn, tall);
    // Ảnh chụp giữ dạng JPEG cho nhẹ, hình vẽ dùng PNG để nét không bị nhòe.
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, type === "image/jpeg" ? type : "image/png", 0.9),
    );
    return { id, blob: blob ?? original };
  } finally {
    bitmap.close();
  }
}
