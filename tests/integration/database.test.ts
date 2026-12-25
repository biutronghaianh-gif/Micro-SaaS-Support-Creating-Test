import { PGlite } from "@electric-sql/pglite";
import { asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeEach, describe, expect, it } from "vitest";
import * as s from "@/db/schema";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";

// Phần tối thiểu mà Supabase có sẵn và migration dựa vào.
const SUPABASE_STUB = `
  create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
  grant usage on schema public, auth to authenticated;
  alter default privileges in schema public grant all on tables to authenticated;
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
      .values({ examId, orderIndex: 1, passage: "p" })
      .returning();
    const [other] = await db.insert(s.exams).values({ ownerId: A, title: "Đề khác" }).returning();
    const q = { groupId: g!.id, orderIndex: 1, content: "q" };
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
        { examId, orderIndex: 1, content: "một" },
        { examId, orderIndex: 2, content: "hai" },
      ])
      .returning();
    await db.transaction(async (tx) => {
      await tx.update(s.questions).set({ orderIndex: 2 }).where(eq(s.questions.id, q1!.id));
      await tx.update(s.questions).set({ orderIndex: 1 }).where(eq(s.questions.id, q2!.id));
    });
    const rows = await db.select().from(s.questions).orderBy(asc(s.questions.orderIndex));
    expect(rows.map((r) => r.content)).toEqual(["hai", "một"]);
    expect(
      await errorCode(db.insert(s.questions).values({ examId, orderIndex: 1, content: "trùng" })),
    ).toBe("23505");
  });
});

it("không cho sửa mã đề đã tạo", async () => {
  const [batch] = await db
    .insert(s.shuffleBatches)
    .values({ examId, snapshot: {}, algoVersion: 1 })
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
    await db.insert(s.questions).values({ examId, orderIndex: 1, content: "q" });
    await db.insert(s.shuffleBatches).values({ examId, snapshot: {}, algoVersion: 1 });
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
      await errorCode(db.insert(s.questions).values({ examId, orderIndex: 9, content: "x" })),
    ).toBe("42501");
  });

  it("người dùng không tự tăng được credit", async () => {
    await loginAs(A);
    expect(await db.update(s.creditAccounts).set({ balance: 999 }).returning()).toEqual([]);
    expect(
      await errorCode(db.insert(s.creditLedger).values({ userId: A, delta: 9, reason: "bonus" })),
    ).toBe("42501");
    expect(await balance()).toBe(0);
  });
});
