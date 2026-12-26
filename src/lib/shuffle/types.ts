import type { questionType } from "@/db/schema/enums";

// Dữ liệu đầu vào, cũng là nội dung lưu vào shuffle_batches.snapshot.
// Tên trường khớp với schema database.
export interface ExamSnapshot {
  groups: SnapshotGroup[];
  questions: SnapshotQuestion[];
}

export interface SnapshotGroup {
  id: string;
  passage: string;
  shuffleQuestions: boolean;
}

export interface SnapshotQuestion {
  id: string;
  groupId: string | null;
  orderIndex: number;
  content: string;
  questionType: (typeof questionType.enumValues)[number];
  shuffleOptions: boolean;
  options: SnapshotOption[];
}

export interface SnapshotOption {
  position: number;
  content: string;
  isCorrect: boolean;
  isFixed: boolean;
}

export interface ShuffleSettings {
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
}

// Phần tử thứ i là câu số i + 1 của mã đề.
export type VariantLayout = {
  questionId: string;
  // options[0] là position gốc của đáp án được in ở chữ A, v.v.
  options: number[];
}[];

export interface Variant {
  seed: string;
  layout: VariantLayout;
  // Số câu trong mã đề -> chữ cái đúng.
  answerKey: Record<string, string>;
}

export type CodedVariant = Variant & { code: string };
