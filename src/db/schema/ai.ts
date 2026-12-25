import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUid } from "drizzle-orm/supabase";
import { aiJobKind, aiJobStatus } from "./enums";
import { exams } from "./exams";
import { profiles } from "./users";

export const aiJobs = pgTable(
  "ai_jobs",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    examId: uuid("exam_id").references(() => exams.id, { onDelete: "set null" }),
    kind: aiJobKind().notNull(),
    status: aiJobStatus().notNull().default("queued"),
    model: text(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    creditsCost: integer("credits_cost").notNull(),
    // JSON từ AI, trước khi giáo viên duyệt và lưu vào đề.
    result: jsonb(),
    error: text(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [
    index("ai_jobs_user_idx").on(t.userId, t.createdAt.desc()),
    index("ai_jobs_exam_idx").on(t.examId),
    check("ai_jobs_cost_not_negative", sql`${t.creditsCost} >= 0`),
    pgPolicy("own_select", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.userId} = ${authUid}`,
    }),
  ],
);
