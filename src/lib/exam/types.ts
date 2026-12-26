import type { ParsedQuestion } from "@/lib/parser";
import type { PlanCell } from "@/lib/pick";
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
  chapter: string | null;
  explanation: string | null;
  // Điều bộ đọc đề chưa chắc chắn. Giáo viên bấm "Đã xem" thì thành null.
  warning: string | null;
  groupId: string | null;
}

// Lời dẫn hoặc đoạn văn in một lần, ngay trước các câu dùng nó.
// Số câu nhắc trong đoạn là số trong id của câu ("q3" là 3), không đổi khi thêm hay xóa câu.
export interface DraftGroup {
  id: string;
  passage: string;
}

// Các câu đã rút từ ngân hàng. Cùng ngân hàng, plan và seed thì rút lại được đúng các câu này.
export interface QuestionPick {
  version: number;
  seed: string;
  plan: PlanCell[];
  ids: string[];
}

export interface ExamDraft {
  title: string;
  school: string;
  durationMinutes: number;
  questions: DraftQuestion[];
  groups: DraftGroup[];
  // Khác null thì questions là cả ngân hàng, chỉ các câu trong pick.ids được đem trộn.
  pick: QuestionPick | null;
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
