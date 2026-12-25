CREATE TYPE "public"."ai_job_kind" AS ENUM('parse', 'generate', 'explain', 'check');--> statement-breakpoint
CREATE TYPE "public"."ai_job_status" AS ENUM('queued', 'running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."difficulty" AS ENUM('nhan_biet', 'thong_hieu', 'van_dung', 'van_dung_cao');--> statement-breakpoint
CREATE TYPE "public"."exam_source" AS ENUM('paste', 'docx', 'pdf', 'manual');--> statement-breakpoint
CREATE TYPE "public"."exam_status" AS ENUM('draft', 'ready');--> statement-breakpoint
CREATE TYPE "public"."ledger_reason" AS ENUM('purchase', 'ai_charge', 'ai_refund', 'bonus');--> statement-breakpoint
CREATE TYPE "public"."order_status" AS ENUM('pending', 'paid', 'expired', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."payment_provider" AS ENUM('payos', 'sepay');--> statement-breakpoint
CREATE TYPE "public"."question_type" AS ENUM('single_choice', 'true_false', 'short_answer');--> statement-breakpoint
CREATE TABLE "ai_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"exam_id" uuid,
	"kind" "ai_job_kind" NOT NULL,
	"status" "ai_job_status" DEFAULT 'queued' NOT NULL,
	"model" text,
	"input_tokens" integer,
	"output_tokens" integer,
	"credits_cost" integer NOT NULL,
	"result" jsonb,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	CONSTRAINT "ai_jobs_cost_not_negative" CHECK ("ai_jobs"."credits_cost" >= 0)
);
--> statement-breakpoint
ALTER TABLE "ai_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "credit_accounts" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"balance" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "credit_accounts_balance_not_negative" CHECK ("credit_accounts"."balance" >= 0)
);
--> statement-breakpoint
ALTER TABLE "credit_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "credit_ledger" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"delta" integer NOT NULL,
	"reason" "ledger_reason" NOT NULL,
	"order_id" uuid,
	"ai_job_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "credit_ledger_order_key" UNIQUE("order_id"),
	CONSTRAINT "credit_ledger_job_reason_key" UNIQUE("ai_job_id","reason"),
	CONSTRAINT "credit_ledger_reason_valid" CHECK (case "credit_ledger"."reason"
        when 'purchase' then "credit_ledger"."delta" > 0 and "credit_ledger"."order_id" is not null and "credit_ledger"."ai_job_id" is null
        when 'ai_charge' then "credit_ledger"."delta" < 0 and "credit_ledger"."ai_job_id" is not null and "credit_ledger"."order_id" is null
        when 'ai_refund' then "credit_ledger"."delta" > 0 and "credit_ledger"."ai_job_id" is not null and "credit_ledger"."order_id" is null
        when 'bonus' then "credit_ledger"."delta" > 0 and "credit_ledger"."ai_job_id" is null and "credit_ledger"."order_id" is null
      end)
);
--> statement-breakpoint
ALTER TABLE "credit_ledger" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "payment_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_id" uuid,
	"provider" "payment_provider" NOT NULL,
	"external_id" text NOT NULL,
	"amount_vnd" integer NOT NULL,
	"payload" jsonb NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "payment_events_provider_external_key" UNIQUE("provider","external_id")
);
--> statement-breakpoint
ALTER TABLE "payment_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "payment_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"order_code" bigint GENERATED ALWAYS AS IDENTITY (sequence name "payment_orders_order_code_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 100001 CACHE 1),
	"provider" "payment_provider" NOT NULL,
	"amount_vnd" integer NOT NULL,
	"credits" integer NOT NULL,
	"status" "order_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paid_at" timestamp with time zone,
	CONSTRAINT "payment_orders_order_code_key" UNIQUE("order_code"),
	CONSTRAINT "payment_orders_amount_positive" CHECK ("payment_orders"."amount_vnd" > 0),
	CONSTRAINT "payment_orders_credits_positive" CHECK ("payment_orders"."credits" > 0)
);
--> statement-breakpoint
ALTER TABLE "payment_orders" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"title" text NOT NULL,
	"subject" text,
	"duration_minutes" integer,
	"source" "exam_source" DEFAULT 'paste' NOT NULL,
	"source_file_path" text,
	"status" "exam_status" DEFAULT 'draft' NOT NULL,
	"warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "exams_duration_positive" CHECK ("exams"."duration_minutes" > 0)
);
--> statement-breakpoint
ALTER TABLE "exams" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "question_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"order_index" integer NOT NULL,
	"passage" text NOT NULL,
	"shuffle_questions" boolean DEFAULT true NOT NULL,
	CONSTRAINT "question_groups_id_exam_key" UNIQUE("id","exam_id")
);
--> statement-breakpoint
ALTER TABLE "question_groups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "question_options" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"question_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"content" text NOT NULL,
	"is_correct" boolean DEFAULT false NOT NULL,
	"is_fixed" boolean DEFAULT false NOT NULL,
	CONSTRAINT "question_options_position_valid" CHECK ("question_options"."position" >= 0)
);
--> statement-breakpoint
ALTER TABLE "question_options" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"group_id" uuid,
	"order_index" integer NOT NULL,
	"content" text NOT NULL,
	"question_type" "question_type" DEFAULT 'single_choice' NOT NULL,
	"difficulty" "difficulty",
	"has_formula" boolean DEFAULT false NOT NULL,
	"explanation" text,
	"shuffle_options" boolean DEFAULT true NOT NULL,
	"short_answer" text,
	"warning" text,
	CONSTRAINT "questions_short_answer_type" CHECK ("questions"."short_answer" is null or "questions"."question_type" = 'short_answer')
);
--> statement-breakpoint
ALTER TABLE "questions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "exam_variants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"code" text NOT NULL,
	"seed" text NOT NULL,
	"layout" jsonb NOT NULL,
	"answer_key" jsonb NOT NULL,
	CONSTRAINT "exam_variants_batch_code_key" UNIQUE("batch_id","code")
);
--> statement-breakpoint
ALTER TABLE "exam_variants" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "shuffle_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"exam_id" uuid NOT NULL,
	"snapshot" jsonb NOT NULL,
	"algo_version" smallint NOT NULL,
	"shuffle_questions" boolean DEFAULT true NOT NULL,
	"shuffle_options" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "shuffle_batches" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"display_name" text,
	"school_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "ai_jobs" ADD CONSTRAINT "ai_jobs_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_jobs" ADD CONSTRAINT "ai_jobs_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_accounts" ADD CONSTRAINT "credit_accounts_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_ledger" ADD CONSTRAINT "credit_ledger_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_ledger" ADD CONSTRAINT "credit_ledger_order_id_payment_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."payment_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "credit_ledger" ADD CONSTRAINT "credit_ledger_ai_job_id_ai_jobs_id_fk" FOREIGN KEY ("ai_job_id") REFERENCES "public"."ai_jobs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_order_id_payment_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."payment_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_orders" ADD CONSTRAINT "payment_orders_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."profiles"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exams" ADD CONSTRAINT "exams_owner_id_profiles_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_groups" ADD CONSTRAINT "question_groups_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "question_options" ADD CONSTRAINT "question_options_question_id_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."questions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exam_variants" ADD CONSTRAINT "exam_variants_batch_id_shuffle_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."shuffle_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shuffle_batches" ADD CONSTRAINT "shuffle_batches_exam_id_exams_id_fk" FOREIGN KEY ("exam_id") REFERENCES "public"."exams"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_id_users_id_fk" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_jobs_user_idx" ON "ai_jobs" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "ai_jobs_exam_idx" ON "ai_jobs" USING btree ("exam_id");--> statement-breakpoint
CREATE INDEX "credit_ledger_user_idx" ON "credit_ledger" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "payment_events_order_idx" ON "payment_events" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "payment_orders_user_idx" ON "payment_orders" USING btree ("user_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "exams_owner_idx" ON "exams" USING btree ("owner_id","updated_at" DESC NULLS LAST) WHERE "exams"."deleted_at" is null;--> statement-breakpoint
CREATE INDEX "questions_group_idx" ON "questions" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "shuffle_batches_exam_idx" ON "shuffle_batches" USING btree ("exam_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE POLICY "own_select" ON "ai_jobs" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("ai_jobs"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "own_select" ON "credit_accounts" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("credit_accounts"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "own_select" ON "credit_ledger" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("credit_ledger"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "own_select" ON "payment_orders" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("payment_orders"."user_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "own_all" ON "exams" AS PERMISSIVE FOR ALL TO "authenticated" USING ("exams"."owner_id" = (select auth.uid())) WITH CHECK ("exams"."owner_id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "own_all" ON "question_groups" AS PERMISSIVE FOR ALL TO "authenticated" USING (exists (select 1 from exams e where e.id = exam_id and e.owner_id = (select auth.uid()))) WITH CHECK (exists (select 1 from exams e where e.id = exam_id and e.owner_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "own_all" ON "question_options" AS PERMISSIVE FOR ALL TO "authenticated" USING (exists (select 1 from questions q join exams e on e.id = q.exam_id where q.id = question_id and e.owner_id = (select auth.uid()))) WITH CHECK (exists (select 1 from questions q join exams e on e.id = q.exam_id where q.id = question_id and e.owner_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "own_all" ON "questions" AS PERMISSIVE FOR ALL TO "authenticated" USING (exists (select 1 from exams e where e.id = exam_id and e.owner_id = (select auth.uid()))) WITH CHECK (exists (select 1 from exams e where e.id = exam_id and e.owner_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "own_select" ON "exam_variants" AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (select 1 from shuffle_batches b join exams e on e.id = b.exam_id where b.id = batch_id and e.owner_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "own_select" ON "shuffle_batches" AS PERMISSIVE FOR SELECT TO "authenticated" USING (exists (select 1 from exams e where e.id = exam_id and e.owner_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "own_select" ON "profiles" AS PERMISSIVE FOR SELECT TO "authenticated" USING ("profiles"."id" = (select auth.uid()));--> statement-breakpoint
CREATE POLICY "own_update" ON "profiles" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ("profiles"."id" = (select auth.uid())) WITH CHECK ("profiles"."id" = (select auth.uid()));