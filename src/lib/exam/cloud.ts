import type { PostgrestError } from "@supabase/supabase-js";
import { supabase } from "@/lib/auth/client";
import { toSnapshot } from "./draft";
import type { Batch, ExamDraft } from "./types";

export interface ExamSummary {
  id: string;
  title: string;
  updatedAt: string;
  questionCount: number;
}

export interface SavedExam {
  updatedAt: string;
  draft: ExamDraft;
  batch: Batch | null;
}

// Đề trên tài khoản đã đổi từ lần lưu trước, đã bị xóa, hoặc thuộc tài khoản khác.
export class ExamConflictError extends Error {
  override name = "ExamConflictError";
}

function check(error: PostgrestError | null) {
  if (error?.message === "exam_conflict") throw new ExamConflictError();
  if (error) throw new Error(error.message);
}

// Trả về mốc thời gian cần đưa lại ở lần lưu sau.
export async function saveExam(
  id: string,
  { updatedAt, draft, batch }: { updatedAt: string | null; draft: ExamDraft; batch: Batch | null },
): Promise<string> {
  const { groups } = toSnapshot(draft);
  const { data, error } = await supabase.rpc("save_exam", {
    p_id: id,
    p_expected: updatedAt,
    p_draft: {
      ...draft,
      groups: draft.groups.map((g) => ({
        ...g,
        shuffleQuestions: groups.find((s) => s.id === g.id)?.shuffleQuestions,
      })),
    },
    p_batch: batch,
  });
  check(error);
  return data;
}

export async function loadExam(id: string): Promise<SavedExam | null> {
  const { data, error } = await supabase.rpc("load_exam", { p_id: id });
  check(error);
  return data;
}

export async function listExams(): Promise<ExamSummary[]> {
  const { data, error } = await supabase
    .from("exams")
    .select("id, title, updated_at, questions(count)")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .overrideTypes<{ id: string; title: string; updated_at: string; questions: { count: number }[] }[], { merge: false }>();
  check(error);
  return (data ?? []).map((e) => ({
    id: e.id,
    title: e.title,
    updatedAt: e.updated_at,
    questionCount: e.questions[0]?.count ?? 0,
  }));
}

// Đề bị xóa vẫn còn trong database, nên hoàn tác được.
export async function setExamDeleted(id: string, deleted: boolean): Promise<void> {
  const { error } = await supabase
    .from("exams")
    .update({ deleted_at: deleted ? new Date().toISOString() : null })
    .eq("id", id);
  check(error);
}
