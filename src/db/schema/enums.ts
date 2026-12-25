import { pgEnum } from "drizzle-orm/pg-core";

export const examStatus = pgEnum("exam_status", ["draft", "ready"]);
export const examSource = pgEnum("exam_source", ["paste", "docx", "pdf", "manual"]);
export const questionType = pgEnum("question_type", [
  "single_choice",
  "true_false",
  "short_answer",
]);
export const difficulty = pgEnum("difficulty", [
  "nhan_biet",
  "thong_hieu",
  "van_dung",
  "van_dung_cao",
]);
export const aiJobKind = pgEnum("ai_job_kind", ["parse", "generate", "explain", "check"]);
export const aiJobStatus = pgEnum("ai_job_status", ["queued", "running", "succeeded", "failed"]);
export const ledgerReason = pgEnum("ledger_reason", [
  "purchase",
  "ai_charge",
  "ai_refund",
  "bonus",
]);
export const paymentProvider = pgEnum("payment_provider", ["payos", "sepay"]);
export const orderStatus = pgEnum("order_status", ["pending", "paid", "expired", "cancelled"]);
