import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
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
import { difficulty, examSource, examStatus, questionType } from "./enums";
import { profiles } from "./users";

// Migration 0001 thêm các ràng buộc Drizzle chưa khai báo được:
// - thứ tự câu, nhóm, đáp án không trùng (deferrable, để đổi chỗ trong một transaction)
// - questions.group_id phải trỏ tới nhóm thuộc cùng một đề

export const exams = pgTable(
  "exams",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "cascade" }),
    title: text().notNull(),
    schoolName: text("school_name").notNull().default(""),
    subject: text(),
    durationMinutes: integer("duration_minutes"),
    source: examSource().notNull().default("paste"),
    sourceFilePath: text("source_file_path"),
    status: examStatus().notNull().default("draft"),
    warnings: jsonb().$type<string[]>().notNull().default([]),
    // Phần chữ trong file gốc không thuộc câu nào.
    unassigned: jsonb().$type<string[]>().notNull().default([]),
    // Cách rút câu từ ngân hàng, null là dùng hết các câu.
    pick: jsonb(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("exams_owner_idx").on(t.ownerId, t.updatedAt.desc()).where(sql`${t.deletedAt} is null`),
    check("exams_duration_positive", sql`${t.durationMinutes} > 0`),
    pgPolicy("own_all", {
      for: "all",
      to: authenticatedRole,
      using: sql`${t.ownerId} = ${authUid}`,
      withCheck: sql`${t.ownerId} = ${authUid}`,
    }),
  ],
);

const ownsExam = sql`exists (select 1 from exams e where e.id = exam_id and e.owner_id = ${authUid})`;

// Đoạn văn hoặc bảng số liệu dùng chung cho nhiều câu, được trộn như một khối.
export const questionGroups = pgTable(
  "question_groups",
  {
    id: uuid().primaryKey().defaultRandom(),
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    // Id trong bản nháp ("g1"), giữ nguyên vì snapshot của mã đề nhắc tới nó.
    ref: text().notNull(),
    orderIndex: integer("order_index").notNull(),
    passage: text().notNull(),
    shuffleQuestions: boolean("shuffle_questions").notNull().default(true),
  },
  (t) => [
    unique("question_groups_id_exam_key").on(t.id, t.examId),
    unique("question_groups_exam_ref_key").on(t.examId, t.ref),
    pgPolicy("own_all", { for: "all", to: authenticatedRole, using: ownsExam, withCheck: ownsExam }),
  ],
);

export const questions = pgTable(
  "questions",
  {
    id: uuid().primaryKey().defaultRandom(),
    examId: uuid("exam_id")
      .notNull()
      .references(() => exams.id, { onDelete: "cascade" }),
    groupId: uuid("group_id"),
    // Id trong bản nháp ("q3"). Thuật toán trộn và số câu trong đoạn dùng chung dựa vào id này.
    ref: text().notNull(),
    orderIndex: integer("order_index").notNull(),
    content: text().notNull(),
    questionType: questionType("question_type").notNull().default("single_choice"),
    difficulty: difficulty(),
    chapter: text(),
    hasFormula: boolean("has_formula").notNull().default(false),
    explanation: text(),
    shuffleOptions: boolean("shuffle_options").notNull().default(true),
    shortAnswer: text("short_answer"),
    warning: text(),
  },
  (t) => [
    index("questions_group_idx").on(t.groupId),
    unique("questions_exam_ref_key").on(t.examId, t.ref),
    check(
      "questions_short_answer_type",
      sql`${t.shortAnswer} is null or ${t.questionType} = 'short_answer'`,
    ),
    pgPolicy("own_all", { for: "all", to: authenticatedRole, using: ownsExam, withCheck: ownsExam }),
  ],
);

const ownsQuestion = sql`exists (select 1 from questions q join exams e on e.id = q.exam_id where q.id = question_id and e.owner_id = ${authUid})`;

export const questionOptions = pgTable(
  "question_options",
  {
    id: uuid().primaryKey().defaultRandom(),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id, { onDelete: "cascade" }),
    // 0 = A, 1 = B, ... Chữ cái được tính khi hiển thị.
    position: smallint().notNull(),
    content: text().notNull(),
    isCorrect: boolean("is_correct").notNull().default(false),
    isFixed: boolean("is_fixed").notNull().default(false),
  },
  (t) => [
    check("question_options_position_valid", sql`${t.position} >= 0`),
    pgPolicy("own_all", {
      for: "all",
      to: authenticatedRole,
      using: ownsQuestion,
      withCheck: ownsQuestion,
    }),
  ],
);
