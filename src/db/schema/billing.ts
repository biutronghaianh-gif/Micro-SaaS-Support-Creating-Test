import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { authenticatedRole, authUid } from "drizzle-orm/supabase";
import { aiJobs } from "./ai";
import { ledgerReason, orderStatus, paymentProvider } from "./enums";
import { profiles } from "./users";

export const paymentOrders = pgTable(
  "payment_orders",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    // Mã đơn dạng số, dùng trong nội dung chuyển khoản VietQR.
    orderCode: bigint("order_code", { mode: "number" })
      .generatedAlwaysAsIdentity({ startWith: 100001 })
      .unique("payment_orders_order_code_key"),
    provider: paymentProvider().notNull(),
    amountVnd: integer("amount_vnd").notNull(),
    credits: integer().notNull(),
    status: orderStatus().notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
  },
  (t) => [
    index("payment_orders_user_idx").on(t.userId, t.createdAt.desc()),
    check("payment_orders_amount_positive", sql`${t.amountVnd} > 0`),
    check("payment_orders_credits_positive", sql`${t.credits} > 0`),
    pgPolicy("own_select", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.userId} = ${authUid}`,
    }),
  ],
);

// Webhook gốc. Không có policy nào: chỉ server đọc và ghi.
export const paymentEvents = pgTable(
  "payment_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    // null = tiền đã về nhưng chưa khớp được đơn nào.
    orderId: uuid("order_id").references(() => paymentOrders.id, { onDelete: "restrict" }),
    provider: paymentProvider().notNull(),
    // SePay: `id`. PayOS: `reference`.
    externalId: text("external_id").notNull(),
    amountVnd: integer("amount_vnd").notNull(),
    payload: jsonb().notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
  },
  (t) => [
    unique("payment_events_provider_external_key").on(t.provider, t.externalId),
    index("payment_events_order_idx").on(t.orderId),
  ],
).enableRLS();

// Không cập nhật `balance` trực tiếp: thêm dòng vào creditLedger, trigger sẽ cập nhật.
export const creditAccounts = pgTable(
  "credit_accounts",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => profiles.id, { onDelete: "cascade" }),
    balance: integer().notNull().default(0),
  },
  (t) => [
    check("credit_accounts_balance_not_negative", sql`${t.balance} >= 0`),
    pgPolicy("own_select", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.userId} = ${authUid}`,
    }),
  ],
);

export const creditLedger = pgTable(
  "credit_ledger",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => profiles.id, { onDelete: "restrict" }),
    delta: integer().notNull(),
    reason: ledgerReason().notNull(),
    orderId: uuid("order_id")
      .unique("credit_ledger_order_key")
      .references(() => paymentOrders.id, { onDelete: "restrict" }),
    aiJobId: uuid("ai_job_id").references(() => aiJobs.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // Mỗi việc AI trừ một lần và hoàn một lần.
    unique("credit_ledger_job_reason_key").on(t.aiJobId, t.reason),
    index("credit_ledger_user_idx").on(t.userId, t.createdAt.desc()),
    check(
      "credit_ledger_reason_valid",
      sql`case ${t.reason}
        when 'purchase' then ${t.delta} > 0 and ${t.orderId} is not null and ${t.aiJobId} is null
        when 'ai_charge' then ${t.delta} < 0 and ${t.aiJobId} is not null and ${t.orderId} is null
        when 'ai_refund' then ${t.delta} > 0 and ${t.aiJobId} is not null and ${t.orderId} is null
        when 'bonus' then ${t.delta} > 0 and ${t.aiJobId} is null and ${t.orderId} is null
      end`,
    ),
    pgPolicy("own_select", {
      for: "select",
      to: authenticatedRole,
      using: sql`${t.userId} = ${authUid}`,
    }),
  ],
);
