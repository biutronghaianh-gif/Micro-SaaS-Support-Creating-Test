import type { PostgrestError } from "@supabase/supabase-js";
import { supabase } from "@/lib/auth/client";
import { toSnapshot } from "./draft";
import { getImage, imageIds, putImages, type StoredImage } from "./images";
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

const IMAGE_BUCKET = "exam-images";
const PARALLEL = 4;

async function eachImage(content: unknown, work: (id: string) => Promise<void>) {
  const ids = imageIds(JSON.stringify(content));
  const next = async () => {
    for (let id = ids.pop(); id !== undefined; id = ids.pop()) await work(id);
  };
  await Promise.all(Array.from({ length: PARALLEL }, next));
}

// Đường dẫn của những hình chắc chắn đã có trên tài khoản, để lần lưu sau không gửi lại.
const uploaded = new Set<string>();

async function uploadImages(ownerId: string, content: unknown) {
  await eachImage(content, async (id) => {
    const path = `${ownerId}/${id}`;
    const blob = uploaded.has(path) ? null : await getImage(id);
    if (!blob) return;
    const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, blob, { contentType: blob.type });
    // Id là mã băm của hình, nên trùng tên nghĩa là đúng hình đó đã được gửi trước đây.
    if (error && !("statusCode" in error && error.statusCode === "409")) throw error;
    uploaded.add(path);
  });
}

// Hình không tải được thì để trống, trong đề sẽ có dòng báo ở chỗ đó.
async function downloadImages(ownerId: string, content: unknown) {
  const images: StoredImage[] = [];
  await eachImage(content, async (id) => {
    const path = `${ownerId}/${id}`;
    if (await getImage(id)) return;
    const { data } = await supabase.storage.from(IMAGE_BUCKET).download(path);
    if (!data) return;
    images.push({ id, blob: data });
    uploaded.add(path);
  });
  await putImages(images);
}

// Trả về mốc thời gian cần đưa lại ở lần lưu sau.
export async function saveExam(
  ownerId: string,
  id: string,
  { updatedAt, draft, batch }: { updatedAt: string | null; draft: ExamDraft; batch: Batch | null },
): Promise<string> {
  // Gửi hình trước, để đề đã lưu không bao giờ thiếu hình.
  await uploadImages(ownerId, { draft, batch });
  // Xét trên cả ngân hàng, không chỉ những câu đang được rút.
  const { groups } = toSnapshot({ ...draft, pick: null });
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

export async function loadExam(ownerId: string, id: string): Promise<SavedExam | null> {
  const { data, error } = await supabase.rpc("load_exam", { p_id: id });
  check(error);
  if (data) await downloadImages(ownerId, data);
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
