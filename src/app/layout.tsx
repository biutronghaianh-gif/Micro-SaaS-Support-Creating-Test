import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const beVietnam = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam",
});

const title = "TrộnĐề.vn — Tạo và trộn đề trắc nghiệm";
const description = "Đọc đề Word, PDF, trộn thành nhiều mã đề và in kèm bảng đáp án.";

// Ảnh xem trước khi gửi link là opengraph-image.png, Next tự gắn vào trang.
export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, siteName: "TrộnĐề.vn", locale: "vi_VN", type: "website" },
  twitter: { card: "summary_large_image", title, description },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={beVietnam.variable}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
