import type { difficulty, questionType } from "@/db/schema/enums";

// Dữ liệu trung gian trước khi lưu database. Bộ đọc bằng AI cũng trả về đúng dạng này.
export interface ParsedExam {
  exam_meta: {
    title: string | null;
    subject: string | null;
    duration_minutes: number | null;
    detected_warnings: string[];
  };
  questions: ParsedQuestion[];
}

export interface ParsedQuestion {
  order_index: number;
  content: string;
  question_type: (typeof questionType.enumValues)[number];
  difficulty: (typeof difficulty.enumValues)[number] | null;
  has_formula: boolean;
  explanation: string | null;
  options: ParsedOption[];
  shuffle_options: boolean;
  warning: string | null;
}

export interface ParsedOption {
  label: string;
  content: string;
  is_correct: boolean;
  is_fixed: boolean;
}

// Lời dẫn và đoạn văn dùng chung cho các câu questions[from] đến questions[to].
export interface SharedPassage {
  line: number;
  text: string;
  from: number;
  to: number;
  // Số của các câu đó như ghi trong đề, vì đoạn văn nhắc tới câu theo số này.
  numbers: number[];
}

// Phần chữ không thuộc câu nào: tên trường, đề mục, đoạn văn không rõ dùng cho câu nào.
export interface UnassignedText {
  line: number;
  text: string;
}

// Kết quả đọc file Word hoặc PDF, đưa tiếp vào parseExam.
export interface FileText {
  // Đáp án được tô màu có thêm dấu * phía trước.
  text: string;
  warnings: string[];
  // Hình được nhắc tới trong text bằng thẻ [hình:id:rộngxcao].
  images?: FileImage[];
}

export interface FileImage {
  id: string;
  bytes: Uint8Array;
  type: string;
  // Kích thước khi in, theo px.
  width: number;
  height: number;
  // Phần hình bị cắt ở mỗi cạnh, từ 0 đến 1.
  crop: { left: number; top: number; right: number; bottom: number };
  // Số lần xoay 90 độ theo chiều kim đồng hồ.
  turns: number;
  flipX: boolean;
  flipY: boolean;
}

export interface ParseOptions {
  // Nội dung của file đáp án để riêng, ghép vào đề theo số câu.
  answers?: string;
  // Cảnh báo có sẵn từ bước đọc file, được đưa vào detected_warnings.
  warnings?: readonly string[];
}

export interface ParseResult {
  exam: ParsedExam;
  // Chương của từng câu trong exam.questions. Để riêng vì JSON chuẩn của đề không có trường này.
  chapters: (string | null)[];
  passages: SharedPassage[];
  unassigned: UnassignedText[];
}
