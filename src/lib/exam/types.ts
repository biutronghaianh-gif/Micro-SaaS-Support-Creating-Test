import type { ParsedQuestion } from "@/lib/parser";
import type { CodedVariant, ExamSnapshot } from "@/lib/shuffle";

export interface DraftOption {
  content: string;
  isCorrect: boolean;
  isFixed: boolean;
}

export interface DraftQuestion {
  // Ổn định khi tải lại cùng một đề, vì thuật toán trộn dùng id này cùng với seed.
  id: string;
  content: string;
  options: DraftOption[];
  shuffleOptions: boolean;
  difficulty: ParsedQuestion["difficulty"];
  explanation: string | null;
  // Điều bộ đọc đề chưa chắc chắn. Giáo viên bấm "Đã xem" thì thành null.
  warning: string | null;
}

export interface ExamDraft {
  title: string;
  school: string;
  durationMinutes: number;
  questions: DraftQuestion[];
  // Cảnh báo chung cho cả đề, không thuộc câu nào.
  notes: string[];
  // Phần chữ không nằm trong câu nào, nên cũng không được in ra.
  unassigned: string[];
}

export interface ShuffleConfig {
  count: number;
  startCode: number;
  seed: string;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  keepFixed: boolean;
}

// Một đợt mã đề. Giữ bản chụp câu hỏi lúc trộn, để sửa đề sau đó không làm
// bảng đáp án lệch với đề đã in.
export interface Batch {
  snapshot: ExamSnapshot;
  config: ShuffleConfig;
  algoVersion: number;
  variants: CodedVariant[];
}
