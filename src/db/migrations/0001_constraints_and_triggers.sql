-- Những phần Drizzle chưa khai báo được trong schema TypeScript.

-- Thứ tự không trùng. Deferrable để đổi chỗ hai câu trong cùng một transaction.
ALTER TABLE "question_groups" ADD CONSTRAINT "question_groups_exam_order_key"
  UNIQUE ("exam_id", "order_index") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "questions" ADD CONSTRAINT "questions_exam_order_key"
  UNIQUE ("exam_id", "order_index") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint
ALTER TABLE "question_options" ADD CONSTRAINT "question_options_question_position_key"
  UNIQUE ("question_id", "position") DEFERRABLE INITIALLY DEFERRED;--> statement-breakpoint

-- Nhóm phải thuộc cùng đề với câu hỏi. Xóa nhóm thì câu hỏi vẫn còn.
ALTER TABLE "questions" ADD CONSTRAINT "questions_group_same_exam_fk"
  FOREIGN KEY ("group_id", "exam_id") REFERENCES "question_groups" ("id", "exam_id")
  ON DELETE SET NULL ("group_id");--> statement-breakpoint

-- Mã đề đã tạo và sổ credit chỉ được thêm, không được sửa.
CREATE FUNCTION "reject_update"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  RAISE EXCEPTION '% is immutable', TG_TABLE_NAME;
END $$;--> statement-breakpoint
CREATE TRIGGER "shuffle_batches_immutable" BEFORE UPDATE ON "shuffle_batches"
  FOR EACH ROW EXECUTE FUNCTION "reject_update"();--> statement-breakpoint
CREATE TRIGGER "exam_variants_immutable" BEFORE UPDATE ON "exam_variants"
  FOR EACH ROW EXECUTE FUNCTION "reject_update"();--> statement-breakpoint
CREATE TRIGGER "credit_ledger_immutable" BEFORE UPDATE ON "credit_ledger"
  FOR EACH ROW EXECUTE FUNCTION "reject_update"();--> statement-breakpoint

-- Số dư luôn đi theo sổ credit, trong cùng một transaction.
CREATE FUNCTION "apply_credit"() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  UPDATE public.credit_accounts SET balance = balance + NEW.delta WHERE user_id = NEW.user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'no credit account for user %', NEW.user_id;
  END IF;
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER "credit_ledger_apply" AFTER INSERT ON "credit_ledger"
  FOR EACH ROW EXECUTE FUNCTION "apply_credit"();--> statement-breakpoint

-- Đăng ký xong là có sẵn hồ sơ và ví credit.
CREATE FUNCTION "handle_new_user"() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
    VALUES (NEW.id, NEW.raw_user_meta_data ->> 'full_name');
  INSERT INTO public.credit_accounts (user_id) VALUES (NEW.id);
  RETURN NEW;
END $$;--> statement-breakpoint
CREATE TRIGGER "on_auth_user_created" AFTER INSERT ON "auth"."users"
  FOR EACH ROW EXECUTE FUNCTION "handle_new_user"();
