ALTER TABLE "exams" ADD COLUMN "school_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN "unassigned" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "exams" ADD COLUMN "pick" jsonb;--> statement-breakpoint
ALTER TABLE "question_groups" ADD COLUMN "ref" text NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "ref" text NOT NULL;--> statement-breakpoint
ALTER TABLE "questions" ADD COLUMN "chapter" text;--> statement-breakpoint
ALTER TABLE "shuffle_batches" ADD COLUMN "keep_fixed" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "shuffle_batches" ADD COLUMN "seed" text NOT NULL;--> statement-breakpoint
ALTER TABLE "question_groups" ADD CONSTRAINT "question_groups_exam_ref_key" UNIQUE("exam_id","ref");--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_exam_ref_key" UNIQUE("exam_id","ref");--> statement-breakpoint
CREATE POLICY "own_insert" ON "exam_variants" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (exists (select 1 from shuffle_batches b join exams e on e.id = b.exam_id where b.id = batch_id and e.owner_id = (select auth.uid())));--> statement-breakpoint
CREATE POLICY "own_insert" ON "shuffle_batches" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK (exists (select 1 from exams e where e.id = exam_id and e.owner_id = (select auth.uid())));