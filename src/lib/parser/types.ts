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

// Phần chữ không thuộc câu nào: tiêu đề, lời dẫn, đoạn văn dùng chung.
export interface UnassignedText {
  line: number;
  text: string;
}

// Kết quả đọc file Word hoặc PDF, đưa tiếp vào parseExam.
export interface FileText {
  // Đáp án được tô màu có thêm dấu * phía trước.
  text: string;
  warnings: string[];
}

export interface ParseOptions {
  // Nội dung của file đáp án để riêng, ghép vào đề theo số câu.
  answers?: string;
  // Cảnh báo có sẵn từ bước đọc file, được đưa vào detected_warnings.
  warnings?: readonly string[];
}

export interface ParseResult {
  exam: ParsedExam;
  unassigned: UnassignedText[];
}
