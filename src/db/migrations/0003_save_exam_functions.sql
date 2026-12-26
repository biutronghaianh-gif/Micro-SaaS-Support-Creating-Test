-- Lưu và mở lại trọn một đề trong một lần gọi từ trình duyệt.
-- Cả hai hàm chạy bằng quyền của người gọi, nên RLS vẫn chặn đề của người khác.

-- p_draft là ExamDraft, p_batch là Batch hoặc null (src/lib/exam/types.ts).
-- p_expected là updated_at của lần lưu trước, null khi lưu lần đầu. Đề đã bị sửa ở nơi khác
-- thì báo lỗi exam_conflict thay vì ghi đè.
CREATE FUNCTION "save_exam"(p_id uuid, p_expected timestamptz, p_draft jsonb, p_batch jsonb)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_saved timestamptz := clock_timestamp();
  v_batch uuid;
BEGIN
  IF p_expected IS NULL THEN
    INSERT INTO public.exams (id, owner_id, title, updated_at)
      VALUES (p_id, auth.uid(), '', v_saved)
      ON CONFLICT (id) DO NOTHING;
  ELSE
    UPDATE public.exams SET updated_at = v_saved
      WHERE id = p_id AND updated_at = p_expected AND deleted_at IS NULL;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'exam_conflict';
  END IF;

  UPDATE public.exams SET
    title = p_draft ->> 'title',
    school_name = p_draft ->> 'school',
    duration_minutes = (p_draft ->> 'durationMinutes')::integer,
    warnings = p_draft -> 'notes',
    unassigned = p_draft -> 'unassigned',
    pick = nullif(p_draft -> 'pick', 'null'::jsonb),
    status = CASE WHEN p_batch IS NULL THEN 'draft' ELSE 'ready' END::public.exam_status
  WHERE id = p_id;

  DELETE FROM public.questions WHERE exam_id = p_id;
  DELETE FROM public.question_groups WHERE exam_id = p_id;

  INSERT INTO public.question_groups (exam_id, ref, order_index, passage, shuffle_questions)
    SELECT p_id, g ->> 'id', n, g ->> 'passage', coalesce((g ->> 'shuffleQuestions')::boolean, true)
    FROM jsonb_array_elements(p_draft -> 'groups') WITH ORDINALITY AS t (g, n);

  INSERT INTO public.questions
      (exam_id, ref, order_index, group_id, content, difficulty, chapter, explanation, shuffle_options, warning)
    SELECT p_id, q ->> 'id', n, g.id, q ->> 'content', (q ->> 'difficulty')::public.difficulty,
      q ->> 'chapter', q ->> 'explanation', (q ->> 'shuffleOptions')::boolean, q ->> 'warning'
    FROM jsonb_array_elements(p_draft -> 'questions') WITH ORDINALITY AS t (q, n)
    LEFT JOIN public.question_groups g ON g.exam_id = p_id AND g.ref = q ->> 'groupId';

  INSERT INTO public.question_options (question_id, position, content, is_correct, is_fixed)
    SELECT s.id, n - 1, o ->> 'content', (o ->> 'isCorrect')::boolean, (o ->> 'isFixed')::boolean
    FROM jsonb_array_elements(p_draft -> 'questions') AS q
    JOIN public.questions s ON s.exam_id = p_id AND s.ref = q ->> 'id'
    CROSS JOIN LATERAL jsonb_array_elements(q -> 'options') WITH ORDINALITY AS t (o, n);

  -- Bộ mã đề không sửa được, nên chỉ thêm khi khác với bộ gần nhất.
  IF p_batch IS NOT NULL AND p_batch IS DISTINCT FROM public.latest_batch(p_id) THEN
    INSERT INTO public.shuffle_batches
        (exam_id, snapshot, algo_version, shuffle_questions, shuffle_options, keep_fixed, seed, created_at)
      VALUES (
        p_id, p_batch -> 'snapshot', (p_batch ->> 'algoVersion')::smallint,
        (p_batch #>> '{config,shuffleQuestions}')::boolean,
        (p_batch #>> '{config,shuffleOptions}')::boolean,
        (p_batch #>> '{config,keepFixed}')::boolean,
        p_batch #>> '{config,seed}', v_saved
      ) RETURNING id INTO v_batch;
    INSERT INTO public.exam_variants (batch_id, code, seed, layout, answer_key)
      SELECT v_batch, v ->> 'code', v ->> 'seed', v -> 'layout', v -> 'answerKey'
      FROM jsonb_array_elements(p_batch -> 'variants') AS v;
  END IF;

  RETURN v_saved;
END $$;--> statement-breakpoint

-- Bộ mã đề gần nhất, đúng dạng Batch. Mã đề là các số liền nhau, nên suy ra được số mã và mã đầu.
CREATE FUNCTION "latest_batch"(p_exam_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'snapshot', b.snapshot,
    'algoVersion', b.algo_version,
    'config', jsonb_build_object(
      'count', v.count, 'startCode', v.start_code, 'seed', b.seed,
      'shuffleQuestions', b.shuffle_questions, 'shuffleOptions', b.shuffle_options, 'keepFixed', b.keep_fixed
    ),
    'variants', v.variants
  )
  FROM public.shuffle_batches b
  CROSS JOIN LATERAL (
    SELECT count(*) AS count, min(code::integer) AS start_code,
      jsonb_agg(
        jsonb_build_object('code', code, 'seed', seed, 'layout', layout, 'answerKey', answer_key)
        ORDER BY code::integer
      ) AS variants
    FROM public.exam_variants WHERE batch_id = b.id
  ) v
  WHERE b.exam_id = p_exam_id
  ORDER BY b.created_at DESC
  LIMIT 1
$$;--> statement-breakpoint

-- Trả về null khi đề không có, đã xóa hoặc của người khác.
CREATE FUNCTION "load_exam"(p_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'updatedAt', e.updated_at,
    'batch', public.latest_batch(e.id),
    'draft', jsonb_build_object(
      'title', e.title,
      'school', e.school_name,
      'durationMinutes', e.duration_minutes,
      'notes', e.warnings,
      'unassigned', e.unassigned,
      'pick', e.pick,
      'groups', coalesce((
        SELECT jsonb_agg(jsonb_build_object('id', g.ref, 'passage', g.passage) ORDER BY g.order_index)
        FROM public.question_groups g WHERE g.exam_id = e.id
      ), '[]'),
      'questions', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'id', q.ref,
          'content', q.content,
          'shuffleOptions', q.shuffle_options,
          'difficulty', q.difficulty,
          'chapter', q.chapter,
          'explanation', q.explanation,
          'warning', q.warning,
          'groupId', (SELECT g.ref FROM public.question_groups g WHERE g.id = q.group_id),
          'options', coalesce((
            SELECT jsonb_agg(
              jsonb_build_object('content', o.content, 'isCorrect', o.is_correct, 'isFixed', o.is_fixed)
              ORDER BY o.position
            )
            FROM public.question_options o WHERE o.question_id = q.id
          ), '[]')
        ) ORDER BY q.order_index)
        FROM public.questions q WHERE q.exam_id = e.id
      ), '[]')
    )
  )
  FROM public.exams e
  WHERE e.id = p_id AND e.deleted_at IS NULL
$$;--> statement-breakpoint

-- Quyền gọi từ trình duyệt. Supabase không còn tự cấp quyền cho bảng mới, và bảng nào không
-- có ở đây thì chỉ server đọc được.
REVOKE ALL ON ALL TABLES IN SCHEMA "public" FROM "anon", "authenticated";--> statement-breakpoint
GRANT SELECT, UPDATE ON "profiles" TO "authenticated";--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "exams", "question_groups", "questions", "question_options" TO "authenticated";--> statement-breakpoint
GRANT SELECT, INSERT ON "shuffle_batches", "exam_variants" TO "authenticated";--> statement-breakpoint
GRANT SELECT ON "ai_jobs", "payment_orders", "credit_accounts", "credit_ledger" TO "authenticated";--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION
  "save_exam"(uuid, timestamptz, jsonb, jsonb), "latest_batch"(uuid), "load_exam"(uuid),
  "handle_new_user"(), "apply_credit"(), "reject_update"()
  FROM PUBLIC, "anon", "authenticated";--> statement-breakpoint
GRANT EXECUTE ON FUNCTION
  "save_exam"(uuid, timestamptz, jsonb, jsonb), "latest_batch"(uuid), "load_exam"(uuid)
  TO "authenticated";
