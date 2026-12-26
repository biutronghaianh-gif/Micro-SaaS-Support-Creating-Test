import type { FileText } from "@/lib/parser";
import { putImages, type StoredImage } from "./images";
import { prepareImage } from "./prepare-image";

// File nặng hơn mức này phải đăng nhập mới đọc.
export const FREE_FILE_MB = 50;
export const MAX_FILE_MB = 200;
export const ACCEPTED_FILES = ".docx,.pdf,.txt";

export class FileError extends Error {
  override name = "FileError";
}

function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new FileError("File .txt không dùng bảng mã UTF-8. Hãy lưu lại dạng UTF-8 hoặc dán nội dung đề.");
  }
}

export const needsLogin = (file: File) => file.size > FREE_FILE_MB * 1024 * 1024;

async function storeImages({ text, warnings, images = [] }: FileText): Promise<FileText> {
  // Lần lượt từng hình, vì giải nén nhiều ảnh lớn cùng lúc rất tốn bộ nhớ.
  const prepared: StoredImage[] = [];
  for (const image of images) prepared.push(await prepareImage(image));
  const isSaved = await putImages(prepared);
  const lost = "Trình duyệt không cho lưu hình, hình sẽ mất khi đóng trang";
  return { text, warnings: isSaved ? warnings : [...warnings, lost] };
}

// Đọc file ngay trong trình duyệt, không gửi lên máy chủ.
export async function readFile(file: File): Promise<FileText> {
  const extension = /\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase();
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    throw new FileError(`File nặng quá ${MAX_FILE_MB}MB. Hãy tách thành file nhỏ hơn.`);
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Chỉ tải thư viện đọc file khi cần, để trang mở nhanh.
  switch (extension) {
    case "docx":
    case "doc":
      return storeImages((await import("@/lib/parser/docx")).readDocx(bytes));
    case "pdf": {
      const { GlobalWorkerOptions } = await import("pdfjs-dist/legacy/build/pdf.mjs");
      GlobalWorkerOptions.workerSrc ||= new URL(
        "pdfjs-dist/legacy/build/pdf.worker.mjs",
        import.meta.url,
      ).toString();
      return (await import("@/lib/parser/pdf")).readPdf(bytes);
    }
    case "txt":
      return { text: decodeText(bytes), warnings: [] };
    default:
      throw new FileError("Chỉ nhận file Word (.docx), PDF hoặc .txt.");
  }
}

// Lỗi của bộ đọc đã có câu tiếng Việt, lỗi lạ thì không đưa nguyên văn cho giáo viên.
export function fileErrorMessage(error: unknown): string {
  const known = error instanceof Error && ["FileError", "DocxError", "PdfError"].includes(error.name);
  return known ? error.message : "Không đọc được file này. Hãy thử lưu lại file hoặc dán nội dung đề.";
}
