import { PGlite } from "@electric-sql/pglite";
import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeEach, describe, expect, it } from "vitest";
import * as s from "@/db/schema";
import { createBatch, DEFAULT_CONFIG } from "@/lib/exam/batch";
import { draftFromParsed, toSnapshot } from "@/lib/exam/draft";
import { parseExam } from "@/lib/parser";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

// Phần tối thiểu mà Supabase có sẵn và migration dựa vào.
const SUPABASE_STUB = `
  create role anon;
  create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable
    as $$ select (string_to_array(name, '/'))[1:cardinality(string_to_array(name, '/')) - 1] $$;
  grant usage on schema public, auth, storage to authenticated;
  grant all on storage.objects to authenticated;
`;

let pg: PGlite;
let db: ReturnType<typeof drizzle<typeof s>>;
let examId: string;

// Mã lỗi PostgreSQL của một câu lệnh, hoặc null nếu chạy được.
async function errorCode(query: PromiseLike<unknown>): Promise<string | null> {
  try {
    await query;
    return null;
  } catch (e) {
    const err = e as { code?: string; cause?: { code?: string } };
    return err.cause?.code ?? err.code ?? String(e);
  }
}

const balance = async () =>
  (await db.select().from(s.creditAccounts).where(eq(s.creditAccounts.userId, A)))[0]?.balance;

beforeEach(async () => {
  pg = new PGlite();
  await pg.exec(SUPABASE_STUB);
  db = drizzle(pg, { schema: s });
  await migrate(db, { migrationsFolder: "src/db/migrations" });
  await pg.query(`insert into auth.users values ($1, '{"full_name":"Cô A"}'), ($2, '{}')`, [A, B]);
  const [exam] = await db.insert(s.exams).values({ ownerId: A, title: "Đề A" }).returning();
  examId = exam!.id;
  return () => pg.close();
});

describe("đề gốc", () => {
  it("tạo hồ sơ và ví khi đăng ký", async () => {
    const [p] = await db.select().from(s.profiles).where(eq(s.profiles.id, A));
    expect(p?.displayName).toBe("Cô A");
    expect(await balance()).toBe(0);
  });

  it("không cho câu hỏi thuộc nhóm của đề khác", async () => {
    const [g] = await db
      .insert(s.questionGroups)
      .values({ examId, orderIndex: 1, passage: "p", ref: "g1" })
      .returning();
    const [other] = await db.insert(s.exams).values({ ownerId: A, title: "Đề khác" }).returning();
    const q = { groupId: g!.id, ref: "q1", orderIndex: 1, content: "q" };
    expect(await errorCode(db.insert(s.questions).values({ ...q, examId }))).toBeNull();
    expect(await errorCode(db.insert(s.questions).values({ ...q, examId: other!.id }))).toBe("23503");

    await db.delete(s.questionGroups).where(eq(s.questionGroups.id, g!.id));
    const rows = await db.select().from(s.questions);
    expect(rows).toMatchObject([{ examId, groupId: null }]);
  });

  it("đổi chỗ câu trong một transaction nhưng không cho trùng thứ tự", async () => {
    const [q1, q2] = await db
      .insert(s.questions)
      .values([
        { examId, ref: "q1", orderIndex: 1, content: "một" },
        { examId, ref: "q2", orderIndex: 2, content: "hai" },
      ])
      .returning();
    await db.transaction(async (tx) => {
      await tx.update(s.questions).set({ orderIndex: 2 }).where(eq(s.questions.id, q1!.id));
      await tx.update(s.questions).set({ orderIndex: 1 }).where(eq(s.questions.id, q2!.id));
    });
    const rows = await db.select().from(s.questions).orderBy(asc(s.questions.orderIndex));
    expect(rows.map((r) => r.content)).toEqual(["hai", "một"]);
    expect(
      await errorCode(db.insert(s.questions).values({ examId, ref: "q3", orderIndex: 1, content: "trùng" })),
    ).toBe("23505");
  });
});

it("không cho sửa mã đề đã tạo", async () => {
  const [batch] = await db
    .insert(s.shuffleBatches)
    .values({ examId, snapshot: {}, algoVersion: 1, seed: "TD" })
    .returning();
  const variant = { batchId: batch!.id, code: "101", seed: "x", layout: [], answerKey: { 1: "B" } };
  await db.insert(s.examVariants).values(variant);
  expect(await errorCode(db.insert(s.examVariants).values(variant))).toBe("23505");
  expect(await errorCode(db.update(s.examVariants).set({ seed: "y" }))).toBe("P0001");
  expect(await errorCode(db.update(s.shuffleBatches).set({ snapshot: { a: 1 } }))).toBe("P0001");
});

describe("credit và thanh toán", () => {
  const buy = async () => {
    const [order] = await db
      .insert(s.paymentOrders)
      .values({ userId: A, provider: "payos", amountVnd: 50000, credits: 10 })
      .returning();
    const entry = { userId: A, delta: 10, reason: "purchase" as const, orderId: order!.id };
    await db.insert(s.creditLedger).values(entry);
    return entry;
  };
  const job = async (creditsCost: number) =>
    (await db.insert(s.aiJobs).values({ userId: A, kind: "parse", creditsCost }).returning())[0]!.id;

  it("mỗi đơn chỉ cộng credit một lần", async () => {
    const entry = await buy();
    expect(await errorCode(db.insert(s.creditLedger).values(entry))).toBe("23505");
    expect(await balance()).toBe(10);
  });

  it("mỗi việc AI trừ một lần, hoàn một lần", async () => {
    await buy();
    const aiJobId = await job(4);
    const charge = { userId: A, delta: -4, reason: "ai_charge" as const, aiJobId };
    const refund = { userId: A, delta: 4, reason: "ai_refund" as const, aiJobId };
    await db.insert(s.creditLedger).values(charge);
    expect(await balance()).toBe(6);
    expect(await errorCode(db.insert(s.creditLedger).values(charge))).toBe("23505");
    await db.insert(s.creditLedger).values(refund);
    expect(await errorCode(db.insert(s.creditLedger).values(refund))).toBe("23505");
    expect(await balance()).toBe(10);
  });

  it("từ chối trừ quá số dư và không để lại dòng nào trong sổ", async () => {
    const aiJobId = await job(1);
    expect(
      await errorCode(
        db.insert(s.creditLedger).values({ userId: A, delta: -1, reason: "ai_charge", aiJobId }),
      ),
    ).toBe("23514");
    expect(await db.select().from(s.creditLedger)).toEqual([]);
  });

  it("bỏ webhook gửi trùng", async () => {
    const event = { provider: "sepay" as const, externalId: "1", amountVnd: 1, payload: {} };
    await db.insert(s.paymentEvents).values(event);
    expect(await errorCode(db.insert(s.paymentEvents).values(event))).toBe("23505");
  });
});

describe("phân quyền RLS", () => {
  const loginAs = (uid: string) =>
    pg.exec(`set app.uid = '${uid}'; set role authenticated;`);

  beforeEach(async () => {
    await db.insert(s.questions).values({ examId, ref: "q1", orderIndex: 1, content: "q" });
    await db.insert(s.shuffleBatches).values({ examId, snapshot: {}, algoVersion: 1, seed: "TD" });
  });

  it("chủ đề đọc và sửa được đề của mình", async () => {
    await loginAs(A);
    expect(await db.select().from(s.exams)).toHaveLength(1);
    expect(await db.select().from(s.shuffleBatches)).toHaveLength(1);
    expect(await db.update(s.questions).set({ content: "mới" }).returning()).toHaveLength(1);
  });

  it("người khác không thấy và không ghi được vào đề", async () => {
    await loginAs(B);
    expect(await db.select().from(s.exams)).toEqual([]);
    expect(await db.select().from(s.questions)).toEqual([]);
    expect(await db.select().from(s.shuffleBatches)).toEqual([]);
    expect(
      await errorCode(db.insert(s.questions).values({ examId, ref: "q9", orderIndex: 9, content: "x" })),
    ).toBe("42501");
  });

  it("người dùng không tự tăng được credit", async () => {
    await loginAs(A);
    expect(await errorCode(db.update(s.creditAccounts).set({ balance: 999 }))).toBe("42501");
    expect(
      await errorCode(db.insert(s.creditLedger).values({ userId: A, delta: 9, reason: "bonus" })),
    ).toBe("42501");
    expect(await balance()).toBe(0);
  });

  it("chỉ đọc và ghi hình trong thư mục của mình", async () => {
    const put = (uid: string) => pg.query(`insert into storage.objects values ('exam-images', '${uid}/abc')`);
    await loginAs(A);
    expect(await errorCode(put(A))).toBeNull();
    expect(await errorCode(put(B))).toBe("42501");
    await loginAs(B);
    expect((await pg.query("select * from storage.objects")).rows).toEqual([]);
  });
});

describe("lưu và mở lại đề", () => {
  const ID = "00000000-0000-4000-8000-0000000000e1";
  // Đủ mọi trường, kể cả những trường mà giao diện chỉ thêm khi rút câu theo chương.
  const parsed = draftFromParsed(
    parseExam(`Đề thử
Read the passage and answer questions 1 to 2.
Cats sleep a lot.
Câu 1: Một?
A. a
*B. b
Câu 2: Hai?
*A. a
B. b
Câu 3: Ba?
A. a
B. Cả A và C
*C. c`),
  );
  const draft = {
    ...parsed,
    school: "THPT A",
    notes: ["xem lại"],
    unassigned: ["phần thừa"],
    pick: { version: 1, seed: "x", plan: [], ids: ["q1", "q7"] },
    questions: parsed.questions.map((q, i) => ({
      ...q,
      id: ["q1", "q4", "q7"][i]!,
      chapter: i === 0 ? "Chương 1" : null,
      difficulty: i === 0 ? ("van_dung" as const) : null,
      explanation: i === 1 ? "vì thế" : null,
      warning: i === 2 ? "kiểm tra" : null,
    })),
  };
  const batchOf = (seed: string) => createBatch(toSnapshot(draft), { ...DEFAULT_CONFIG, startCode: 98, seed });

  const loginAs = (uid: string) => pg.exec(`set app.uid = '${uid}'; set role authenticated;`);
  // Giữ thời gian ở dạng chữ như khi gọi qua API, vì Date của JavaScript làm mất phần micro giây.
  const save = async (expected: string | null, content: object, batch: object | null) =>
    (
      await pg.query<{ at: string }>("select to_jsonb(save_exam($1, $2, $3, $4)) #>> '{}' as at", [
        ID,
        expected,
        JSON.stringify(content),
        batch && JSON.stringify(batch),
      ])
    ).rows[0]!.at;
  const load = async () =>
    (await pg.query<{ exam: unknown }>("select load_exam($1) as exam", [ID])).rows[0]!.exam;
  const count = async (table: string) =>
    (await pg.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0]!.n;

  beforeEach(() => loginAs(A));

  it("mở lại đúng y đề và bộ mã đề đã lưu", async () => {
    expect(draft.groups).toHaveLength(1);
    const batch = batchOf("TD-1");
    const updatedAt = await save(null, draft, batch);
    expect(await load()).toEqual({ updatedAt, draft, batch });
  });

  it("lưu lại thì thay câu cũ, và chỉ thêm bộ mã đề khi có thay đổi", async () => {
    const first = await save(null, draft, batchOf("TD-1"));
    const shorter = { ...draft, title: "Tên mới", groups: [], questions: [{ ...draft.questions[2]!, groupId: null }] };
    const second = await save(first, shorter, batchOf("TD-1"));
    expect(await load()).toMatchObject({ draft: shorter });
    expect(await count("question_options")).toBe(3);
    expect(await count("shuffle_batches")).toBe(1);

    await save(second, shorter, batchOf("TD-2"));
    expect(await count("shuffle_batches")).toBe(2);
    expect(await load()).toMatchObject({ batch: { config: { seed: "TD-2" } } });
  });

  it("không ghi đè bản đã được sửa ở nơi khác", async () => {
    const first = await save(null, draft, null);
    await save(first, { ...draft, title: "Bản mới hơn" }, null);
    await expect(save(first, draft, null)).rejects.toThrow("exam_conflict");
    await expect(save(null, draft, null)).rejects.toThrow("exam_conflict");
    expect(await load()).toMatchObject({ draft: { title: "Bản mới hơn" } });
  });

  it("người khác không mở và không ghi đè được", async () => {
    const first = await save(null, draft, null);
    await loginAs(B);
    expect(await load()).toBeNull();
    await expect(save(first, draft, null)).rejects.toThrow("exam_conflict");
    await expect(save(null, draft, null)).rejects.toThrow("exam_conflict");
  });

  it("người chưa đăng nhập không gọi được", async () => {
    await pg.exec("set role anon");
    expect(await errorCode(pg.query("select load_exam($1)", [ID]))).toBe("42501");
    expect(await errorCode(pg.query("select * from exams"))).toBe("42501");
  });
});
