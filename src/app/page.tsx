import { redirect } from "next/navigation";

// Tạm thời vào thẳng màn hình tạo đề, đến khi có trang giới thiệu.
export default function HomePage() {
  redirect("/exams/new");
}
