-- ============================================================================
-- 296 — 자동으로 못 바꾼 새 모델은 «승인 요청»으로
--
-- 295 의 오토파일럿은 새 버전이 설정 한도보다 비싸면 바꾸지 않고 보고만 했다(월요일 이슈 댓글).
-- 대표 요청(2026-12-09) «앞으로 나올 때도 계속 요청해서 모델 갈 수 있도록».
-- 그래서 그런 후보를 표에 남기고, 처음 보인 날 한 번 요청하고, 관리자가 승인하면 가격 한도와
-- 상관없이 실제 호출 점검을 거쳐 바꾼다. 거절한 모델은 다시 묻지 않는다(더 새 모델은 새로 묻는다).
-- ============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.ai_model_candidates (
  purpose     text        NOT NULL CHECK (purpose IN ('text', 'vision')),
  provider    text        NOT NULL,
  model       text        NOT NULL,
  -- pricier: 한도 초과 · unpriced: 단가를 알 수 없음(승인 불가 — 단가 없는 모델로는 경로를 못 바꾼다)
  reason      text        NOT NULL CHECK (reason IN ('pricier', 'unpriced')),
  price       jsonb,      -- {"in","out","source"} micro-USD / 1M tokens
  current_model text,
  current_price jsonb,
  status      text        NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'approved', 'rejected', 'applied', 'failed', 'superseded')),
  first_seen  timestamptz NOT NULL DEFAULT now(),
  last_seen   timestamptz NOT NULL DEFAULT now(),
  decided_by  uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  decided_at  timestamptz,
  note        text,
  PRIMARY KEY (purpose, provider, model)
);
ALTER TABLE public.ai_model_candidates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_model_candidates FROM anon, authenticated;

-- 감시가 오늘 본 후보를 남긴다. 돌려주는 것이 «요청»: 처음 보는 후보, 그리고 단가를 몰라 승인할 수
-- 없던 후보가 단가가 확인돼 승인할 수 있게 된 경우. 매일 같은 요청을 반복하지 않는다.
CREATE OR REPLACE FUNCTION public.record_ai_model_candidates(p_purpose text, p_provider text, p_items jsonb)
  RETURNS TABLE (model text, reason text, price jsonb)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
#variable_conflict use_column
DECLARE it jsonb; c ai_model_candidates%ROWTYPE; v_model text; v_reason text;
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  FOR it IN SELECT * FROM jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) LOOP
    v_model := it->>'model'; v_reason := it->>'reason';
    CONTINUE WHEN coalesce(v_model, '') = '' OR v_reason NOT IN ('pricier', 'unpriced');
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
      IF c.status = 'pending' AND c.reason = 'unpriced' AND v_reason = 'pricier' THEN
        model := v_model; reason := v_reason; price := it->'price';
        RETURN NEXT;
      END IF;
    END IF;
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.record_ai_model_candidates(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_ai_model_candidates(text, text, jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.ai_approved_candidates(p_purpose text, p_provider text)
  RETURNS TABLE (model text, price jsonb, decided_by uuid)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT c.model, c.price, c.decided_by FROM public.ai_model_candidates c
     WHERE auth.role() = 'service_role' AND c.purpose = p_purpose AND c.provider = p_provider AND c.status = 'approved'
     ORDER BY c.decided_at DESC
$$;
REVOKE EXECUTE ON FUNCTION public.ai_approved_candidates(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_approved_candidates(text, text) TO service_role;

CREATE OR REPLACE FUNCTION public.mark_ai_model_candidate(p_purpose text, p_provider text, p_model text, p_status text, p_note text)
  RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  IF p_status NOT IN ('applied', 'failed', 'superseded') THEN RAISE EXCEPTION 'Invalid status'; END IF;
  UPDATE ai_model_candidates SET status = p_status, note = left(p_note, 500)
   WHERE purpose = p_purpose AND provider = p_provider AND model = p_model;
  -- Once one model is applied, older open requests for the same purpose are moot.
  IF p_status = 'applied' THEN
    UPDATE ai_model_candidates SET status = 'superseded', note = 'superseded by ' || p_model
     WHERE purpose = p_purpose AND provider = p_provider AND model <> p_model AND status IN ('pending', 'approved');
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.mark_ai_model_candidate(text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_ai_model_candidate(text, text, text, text, text) TO service_role;

-- 관리자의 승인·거절. 단가를 모르는 후보는 승인할 수 없다.
CREATE OR REPLACE FUNCTION public.admin_decide_ai_model_candidate(p_purpose text, p_provider text, p_model text, p_approve boolean)
  RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c ai_model_candidates%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO c FROM ai_model_candidates WHERE purpose = p_purpose AND provider = p_provider AND model = p_model FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown candidate'; END IF;
  IF c.status NOT IN ('pending', 'failed') THEN RAISE EXCEPTION 'Already decided'; END IF;
  IF p_approve AND c.price IS NULL THEN RAISE EXCEPTION 'Unpriced candidate cannot be approved'; END IF;
  UPDATE ai_model_candidates
     SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
         decided_by = auth.uid(), decided_at = now(), note = NULL
   WHERE purpose = p_purpose AND provider = p_provider AND model = p_model;
  RETURN CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_decide_ai_model_candidate(text, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_decide_ai_model_candidate(text, text, text, boolean) TO authenticated;

-- 감시 함수가 «관리자가 지금 실행» 요청을 받을 때 쓰는 확인(호출자 토큰으로).
CREATE OR REPLACE FUNCTION public.is_admin_caller()
  RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin')
$$;
REVOKE EXECUTE ON FUNCTION public.is_admin_caller() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin_caller() TO authenticated;

-- 관리자 화면: 기존 내용 + 후보.
CREATE OR REPLACE FUNCTION public.admin_ai_autopilot()
  RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'settings', (SELECT to_jsonb(s) FROM ai_autopilot_settings s WHERE id = 1),
    'routes', coalesce((SELECT jsonb_agg(to_jsonb(r) || jsonb_build_object(
        'price', (SELECT jsonb_build_object('in', in_rate, 'out', out_rate) FROM _ai_resolve_rate(r.provider, r.model)))
        ORDER BY r.purpose) FROM ai_model_routes r), '[]'::jsonb),
    'log', coalesce((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.at DESC) FROM (SELECT * FROM ai_model_route_log ORDER BY at DESC LIMIT 30) l), '[]'::jsonb),
    'candidates', coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.status = 'pending' DESC, c.first_seen DESC)
        FROM (SELECT * FROM ai_model_candidates
               WHERE status IN ('pending', 'approved', 'failed') OR decided_at > now() - interval '30 days'
               ORDER BY first_seen DESC LIMIT 20) c), '[]'::jsonb),
    'unacknowledged', (SELECT count(*) FROM ai_known_models WHERE NOT acknowledged AND retired_at IS NULL)
  );
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_ai_autopilot() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ai_autopilot() TO authenticated;

COMMIT;
