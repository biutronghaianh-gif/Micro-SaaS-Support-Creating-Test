-- Hình trong đề nằm ở Storage, đường dẫn là <id người dùng>/<mã băm của hình>.
-- Hình không bao giờ đổi nội dung nên không cần quyền sửa.
INSERT INTO "storage"."buckets" ("id", "name", "public", "file_size_limit", "allowed_mime_types")
  VALUES ('exam-images', 'exam-images', false, 10485760, ARRAY['image/*']);--> statement-breakpoint
CREATE POLICY "exam_images_select" ON "storage"."objects" FOR SELECT TO "authenticated"
  USING (bucket_id = 'exam-images' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);--> statement-breakpoint
CREATE POLICY "exam_images_insert" ON "storage"."objects" FOR INSERT TO "authenticated"
  WITH CHECK (bucket_id = 'exam-images' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);--> statement-breakpoint
CREATE POLICY "exam_images_delete" ON "storage"."objects" FOR DELETE TO "authenticated"
  USING (bucket_id = 'exam-images' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
