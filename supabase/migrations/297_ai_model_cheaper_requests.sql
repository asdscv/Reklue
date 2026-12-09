-- ============================================================================
-- 297 — 더 싼 다른 계열 모델도 «승인 요청»으로
--
-- 대표 지시(2026-12-09) «이미지 읽기 너무 비싸다 싼모델로» 이후 이미지 읽기는 gemma-4-26b 로 옮겼다.
-- 계열 규칙(296)만으로는 다른 계열의 더 싼 모델이 나와도 아무도 모른다. 감시가 지금보다 10% 이상
-- 싼(이미지 읽기는 이미지 입력이 되는) 다른 계열 모델을 찾으면 reason='cheaper' 로 요청한다.
-- 자동 교체는 하지 않는다 — 계열이 다르면 품질은 가격으로 알 수 없다. 승인하면 실제 호출 점검
-- (이미지에 쓰인 숫자 읽기 포함)을 거쳐 바뀐다.
-- ============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';

ALTER TABLE public.ai_model_candidates DROP CONSTRAINT IF EXISTS ai_model_candidates_reason_check;
ALTER TABLE public.ai_model_candidates ADD CONSTRAINT ai_model_candidates_reason_check
  CHECK (reason IN ('pricier', 'unpriced', 'cheaper'));

CREATE OR REPLACE FUNCTION public.record_ai_model_candidates(p_purpose text, p_provider text, p_items jsonb)
  RETURNS TABLE (model text, reason text, price jsonb)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE it jsonb; c ai_model_candidates%ROWTYPE; v_model text; v_reason text;
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) LOOP
    v_model := it->>'model'; v_reason := it->>'reason';
    CONTINUE WHEN coalesce(v_model, '') = '' OR v_reason NOT IN ('pricier', 'unpriced', 'cheaper');
    SELECT * INTO c FROM ai_model_candidates t
     WHERE t.purpose = p_purpose AND t.provider = p_provider AND t.model = v_model FOR UPDATE;
    IF NOT FOUND THEN
      INSERT INTO ai_model_candidates (purpose, provider, model, reason, price, current_model, current_price)
      VALUES (p_purpose, p_provider, v_model, v_reason, it->'price', it->>'current_model', it->'current_price');
      model := v_model; reason := v_reason; price := it->'price';
      RETURN NEXT;
    ELSE
      UPDATE ai_model_candidates t SET
        last_seen = now(),
        reason = CASE WHEN c.status = 'pending' THEN v_reason ELSE t.reason END,
        price = CASE WHEN c.status = 'pending' THEN coalesce(it->'price', t.price) ELSE t.price END,
        current_model = CASE WHEN c.status = 'pending' THEN it->>'current_model' ELSE t.current_model END,
        current_price = CASE WHEN c.status = 'pending' THEN it->'current_price' ELSE t.current_price END
       WHERE t.purpose = p_purpose AND t.provider = p_provider AND t.model = v_model;
      IF c.status = 'pending' AND c.reason = 'unpriced' AND v_reason IN ('pricier', 'cheaper') THEN
        model := v_model; reason := v_reason; price := it->'price';
        RETURN NEXT;
      END IF;
    END IF;
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.record_ai_model_candidates(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_ai_model_candidates(text, text, jsonb) TO service_role;

COMMIT;
