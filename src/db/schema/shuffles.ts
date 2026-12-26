import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  jsonb,
  pgPolicy,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUid } from "drizzle-orm/supabase";
import { exams } from "./exams";

// Hai bảng này chỉ thêm, không sửa (trigger trong migration 0001 chặn UPDATE),
// để in lại đúng mã đề đã phát kể cả khi đề gốc đã đổi.

const ownsBatchExam = sql`exists (select 1 from exams e where e.id = exam_id and e.owner_id = ${authUid})`;

export const shuffleBatches = pgTable(
  "shuffle_batches",
  {
    id: uuid().primaryKey().defaultRandom(),
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    snapshot: jsonb().notNull(),
    algoVersion: smallint("algo_version").notNull(),
    shuffleQuestions: boolean("shuffle_questions").notNull().default(true),
    shuffleOptions: boolean("shuffle_options").notNull().default(true),
    keepFixed: boolean("keep_fixed").notNull().default(true),
    // Mã trộn của cả bộ. Seed riêng của từng mã đề nằm ở exam_variants.
    seed: text().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("shuffle_batches_exam_idx").on(t.examId, t.createdAt.desc()),
    pgPolicy("own_select", { for: "select", to: authenticatedRole, using: ownsBatchExam }),
    pgPolicy("own_insert", { for: "insert", to: authenticatedRole, withCheck: ownsBatchExam }),
  ],
);

const ownsVariantBatch = sql`exists (select 1 from shuffle_batches b join exams e on e.id = b.exam_id where b.id = batch_id and e.owner_id = ${authUid})`;

export const examVariants = pgTable(
  "exam_variants",
  {
    id: uuid().primaryKey().defaultRandom(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => shuffleBatches.id, { onDelete: "cascade" }),
    code: text().notNull(),
    seed: text().notNull(),
    layout: jsonb().notNull(),
    answerKey: jsonb("answer_key").$type<Record<string, string>>().notNull(),
  },
  (t) => [
    unique("exam_variants_batch_code_key").on(t.batchId, t.code),
    pgPolicy("own_select", { for: "select", to: authenticatedRole, using: ownsVariantBatch }),
    pgPolicy("own_insert", { for: "insert", to: authenticatedRole, withCheck: ownsVariantBatch }),
  ],
);
