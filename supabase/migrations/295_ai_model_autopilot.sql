-- ============================================================================
-- 295 — AI 모델 자동 관리(오토파일럿)
--
-- 234 의 감시는 «새 모델이 보인다»까지만 했다. 바꾸는 일은 사람이 했다: 코드의 PROVIDERS 를
-- 고치거나 엣지 시크릿을 바꾸고, ai_pricing_config 에 단가 행을 넣고, ai_known_models 를
-- acknowledged 로 표시했다. 2026-12-09 기준 운영에 아무도 안 본 모델이 20개 넘게 쌓여 있었다.
--
-- 대표 요청(2026-12-09) «api 연결하는 모델 자동 업데이트 — 내가 일일이 관리하지 않아도».
-- 그래서 쓰는 모델을 DB 의 경로(route)로 옮기고, 매일 감시가 경로를 스스로 고친다:
--   • 같은 계열(예: gemini-*-flash-lite, deepseek-*-flash)의 더 새 버전이 나오고
--   • 단가를 알 수 있고(없으면 바꾸지 않는다 — 단가 없는 모델은 학습자에게 43배를 물린다, mig 214)
--   • 단가 상승이 설정 한도 안이고
--   • 실제 호출 점검(JSON 응답, 이미지 읽기)을 통과하면 → 바꾼다. 직전 모델은 대체 목록 맨 앞으로.
--   • 지금 모델이 목록에서 사라지면(퇴역) 살아 있는 다음 후보로 즉시 옮긴다.
-- 사람이 정한 고정(pinned)은 존중한다. 바뀐 일은 전부 ai_model_route_log 에 남는다.
--
-- Jev(채점)는 요청이 `jev-latest` 별칭이라 이미 자동으로 새 버전을 쓰지만, 단가는 응답의 버전 ID
-- 로 찾는다(mig 282). 새 버전 첫 호출부터 단가 없음(→ 비관적 대체 단가)이 되지 않도록, typesafe
-- 의 jev-* 는 정확한 행이 없으면 가장 최근 jev 단가를 이어 쓴다.
-- ============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.ai_model_routes (
  purpose        text        PRIMARY KEY CHECK (purpose IN ('text', 'vision')),
  provider       text        NOT NULL,
  model          text        NOT NULL,
  fallbacks      text[]      NOT NULL DEFAULT '{}',
  pinned         boolean     NOT NULL DEFAULT false,
  reason         text,
  previous_model text,
  changed_at     timestamptz NOT NULL DEFAULT now(),
  checked_at     timestamptz
);
ALTER TABLE public.ai_model_routes ENABLE ROW LEVEL SECURITY;  -- deny-all; RPC only

CREATE TABLE IF NOT EXISTS public.ai_model_route_log (
  id         bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  purpose    text        NOT NULL,
  provider   text        NOT NULL,
  from_model text,
  to_model   text        NOT NULL,
  fallbacks  text[]      NOT NULL DEFAULT '{}',
  actor      text        NOT NULL CHECK (actor IN ('auto', 'admin')),
  reason     text        NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_model_route_log_at ON public.ai_model_route_log (at DESC);
ALTER TABLE public.ai_model_route_log ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.ai_autopilot_settings (
  id                     smallint    PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled                boolean     NOT NULL DEFAULT true,
  -- 새 버전이 이만큼까지 비싸도 자동으로 옮긴다(입력 75%·출력 25% 가중 단가 기준). 넘으면 바꾸지 않고
  -- «결정 필요»로 알린다. 퀴즈 채점·해설처럼 원가로 값을 매기는 곳은 학습자 가격이 따라 오르기 때문.
  max_price_increase_pct integer     NOT NULL DEFAULT 30 CHECK (max_price_increase_pct BETWEEN 0 AND 500),
  updated_at             timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.ai_autopilot_settings (id) VALUES (1) ON CONFLICT DO NOTHING;
ALTER TABLE public.ai_autopilot_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ai_model_routes, public.ai_model_route_log, public.ai_autopilot_settings
  FROM anon, authenticated;

-- ── 단가 조회: typesafe jev-* 는 새 버전에 직전 단가를 이어 쓴다 ─────────────────────
CREATE OR REPLACE FUNCTION public._ai_resolve_rate(p_provider text, p_model text)
  RETURNS TABLE (in_rate bigint, out_rate bigint)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT x.in_rate, x.out_rate FROM (
      SELECT in_micro_usd_per_mtok AS in_rate, out_micro_usd_per_mtok AS out_rate,
             0 AS pri, effective_from, id
        FROM ai_pricing_config
       WHERE provider = p_provider AND model = p_model AND effective_from <= now()
      UNION ALL
      SELECT in_micro_usd_per_mtok, out_micro_usd_per_mtok, 1, effective_from, id
        FROM ai_pricing_config
       WHERE p_provider = 'typesafe' AND p_model LIKE 'jev-%'
         AND provider = 'typesafe' AND model LIKE 'jev-%' AND effective_from <= now()
    ) x
    ORDER BY x.pri, x.effective_from DESC, x.id DESC  -- id DESC = deterministic on same-txn re-price ties
    LIMIT 1
  $$;
REVOKE EXECUTE ON FUNCTION public._ai_resolve_rate(text, text) FROM PUBLIC, anon, authenticated;

-- ── 엣지 함수가 읽는 경로 ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_ai_model_routes()
  RETURNS TABLE (purpose text, provider text, model text, fallbacks text[], pinned boolean)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
  AS $$
    SELECT r.purpose, r.provider, r.model, r.fallbacks, r.pinned
      FROM ai_model_routes r
     WHERE auth.role() = 'service_role'
  $$;
REVOKE EXECUTE ON FUNCTION public.get_ai_model_routes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_ai_model_routes() TO service_role;

-- 감시가 쓰는 상태 한 벌: 경로·설정·단가(공급자 전체)
CREATE OR REPLACE FUNCTION public.ai_autopilot_state(p_provider text)
  RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'settings', (SELECT to_jsonb(s) FROM ai_autopilot_settings s WHERE id = 1),
    'routes', coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM ai_model_routes r), '[]'::jsonb),
    'prices', coalesce((SELECT jsonb_object_agg(model, jsonb_build_object('in', in_micro_usd_per_mtok, 'out', out_micro_usd_per_mtok))
                FROM (SELECT DISTINCT ON (model) model, in_micro_usd_per_mtok, out_micro_usd_per_mtok
                        FROM ai_pricing_config WHERE provider = p_provider AND effective_from <= now()
                       ORDER BY model, effective_from DESC, id DESC) p), '{}'::jsonb));
END $$;
REVOKE EXECUTE ON FUNCTION public.ai_autopilot_state(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_autopilot_state(text) TO service_role;

-- 경로 적용. 단가가 없으면(p_price 로도 못 채우면) 거절한다 — 자동이든 사람이든.
CREATE OR REPLACE FUNCTION public.apply_ai_model_route(
  p_purpose text, p_provider text, p_model text, p_fallbacks text[], p_reason text,
  p_actor text DEFAULT 'auto', p_price jsonb DEFAULT NULL, p_pin boolean DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old ai_model_routes%ROWTYPE; v_fallbacks text[]; v_had boolean;
BEGIN
  IF auth.role() <> 'service_role' AND NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_purpose NOT IN ('text', 'vision') OR coalesce(p_provider, '') = '' OR coalesce(p_model, '') = ''
     OR p_actor NOT IN ('auto', 'admin') OR coalesce(p_reason, '') = '' THEN
    RAISE EXCEPTION 'Invalid route';
  END IF;

  -- A price learned from a public list is written once, marked as such, and never overwrites a
  -- row a human put there.
  IF p_price IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ai_pricing_config WHERE provider = p_provider AND model = p_model) THEN
    IF (p_price->>'in')::bigint IS NULL OR (p_price->>'out')::bigint IS NULL
       OR (p_price->>'in')::bigint < 0 OR (p_price->>'out')::bigint < 0 THEN
      RAISE EXCEPTION 'Invalid price';
    END IF;
    INSERT INTO ai_pricing_config (provider, model, in_micro_usd_per_mtok, out_micro_usd_per_mtok, note)
    VALUES (p_provider, p_model, (p_price->>'in')::bigint, (p_price->>'out')::bigint,
            left(coalesce(p_price->>'note', 'auto: public list price'), 300));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM _ai_resolve_rate(p_provider, p_model)) THEN
    RAISE EXCEPTION 'Unpriced model: %', p_model;  -- a route to it would charge learners the fallback rate
  END IF;

  -- Fallbacks: unpriced ones are dropped rather than refused, and the primary never repeats.
  SELECT coalesce(array_agg(f ORDER BY ord), '{}') INTO v_fallbacks
    FROM (SELECT DISTINCT ON (f) f, ord FROM unnest(coalesce(p_fallbacks, '{}')) WITH ORDINALITY AS u(f, ord)
           WHERE f <> p_model AND f <> '' AND EXISTS (SELECT 1 FROM _ai_resolve_rate(p_provider, f))
           ORDER BY f, ord) d;

  SELECT * INTO v_old FROM ai_model_routes WHERE purpose = p_purpose FOR UPDATE;
  v_had := FOUND;
  IF v_had AND v_old.pinned AND p_actor = 'auto' AND v_old.model = p_model THEN
    -- Pinned: automation may only tidy the fallbacks of the model a human chose.
    NULL;
  ELSIF v_had AND v_old.pinned AND p_actor = 'auto' AND p_reason NOT LIKE 'retired:%' THEN
    RETURN jsonb_build_object('applied', false, 'reason', 'pinned');
  END IF;

  INSERT INTO ai_model_routes AS r (purpose, provider, model, fallbacks, pinned, reason, previous_model, changed_at, checked_at)
  VALUES (p_purpose, p_provider, p_model, v_fallbacks, coalesce(p_pin, false), p_reason, NULL, now(), now())
  ON CONFLICT (purpose) DO UPDATE SET
    provider = EXCLUDED.provider, model = EXCLUDED.model, fallbacks = EXCLUDED.fallbacks,
    pinned = coalesce(p_pin, CASE WHEN p_reason LIKE 'retired:%' THEN false ELSE r.pinned END),
    reason = EXCLUDED.reason,
    previous_model = CASE WHEN r.model <> EXCLUDED.model THEN r.model ELSE r.previous_model END,
    changed_at = CASE WHEN r.model <> EXCLUDED.model OR r.fallbacks <> EXCLUDED.fallbacks OR r.pinned <> coalesce(p_pin, r.pinned)
                      THEN now() ELSE r.changed_at END,
    checked_at = now();

  IF NOT v_had OR v_old.model IS DISTINCT FROM p_model OR v_old.fallbacks IS DISTINCT FROM v_fallbacks
     OR (p_pin IS NOT NULL AND v_old.pinned IS DISTINCT FROM p_pin) THEN
    INSERT INTO ai_model_route_log (purpose, provider, from_model, to_model, fallbacks, actor, reason)
    VALUES (p_purpose, p_provider, v_old.model, p_model, v_fallbacks, p_actor, left(p_reason, 500));
  END IF;
  RETURN jsonb_build_object('applied', true, 'model', p_model, 'fallbacks', v_fallbacks);
END $$;
REVOKE EXECUTE ON FUNCTION public.apply_ai_model_route(text, text, text, text[], text, text, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_ai_model_route(text, text, text, text[], text, text, jsonb, boolean) TO authenticated, service_role;

-- 계열 밖 모델(TTS·실시간·이미지 생성 등)은 사람이 볼 일이 없다 — 이유와 함께 확인 처리.
CREATE OR REPLACE FUNCTION public.auto_acknowledge_ai_models(p_provider text, p_models text[])
  RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v integer;
BEGIN
  IF auth.role() <> 'service_role' THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501'; END IF;
  UPDATE ai_known_models SET acknowledged = true
   WHERE provider = p_provider AND model = ANY(coalesce(p_models, '{}')) AND NOT acknowledged;
  GET DIAGNOSTICS v = ROW_COUNT;
  RETURN v;
END $$;
REVOKE EXECUTE ON FUNCTION public.auto_acknowledge_ai_models(text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.auto_acknowledge_ai_models(text, text[]) TO service_role;

-- ── 관리자 화면 ───────────────────────────────────────────────────────────────────────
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
    'unacknowledged', (SELECT count(*) FROM ai_known_models WHERE NOT acknowledged AND retired_at IS NULL)
  );
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_ai_autopilot() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ai_autopilot() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_set_ai_autopilot(p_enabled boolean, p_max_price_increase_pct integer)
  RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_enabled IS NULL OR p_max_price_increase_pct IS NULL OR p_max_price_increase_pct NOT BETWEEN 0 AND 500 THEN
    RAISE EXCEPTION 'Invalid settings';
  END IF;
  UPDATE ai_autopilot_settings SET enabled = p_enabled, max_price_increase_pct = p_max_price_increase_pct, updated_at = now() WHERE id = 1;
  RETURN (SELECT to_jsonb(s) FROM ai_autopilot_settings s WHERE id = 1);
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_set_ai_autopilot(boolean, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_ai_autopilot(boolean, integer) TO authenticated;

-- 고정 풀기: 다음 감시부터 다시 자동.
CREATE OR REPLACE FUNCTION public.admin_unpin_ai_model_route(p_purpose text)
  RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v ai_model_routes%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  UPDATE ai_model_routes SET pinned = false, changed_at = now() WHERE purpose = p_purpose AND pinned RETURNING * INTO v;
  IF FOUND THEN
    INSERT INTO ai_model_route_log (purpose, provider, from_model, to_model, fallbacks, actor, reason)
    VALUES (v.purpose, v.provider, v.model, v.model, v.fallbacks, 'admin', 'unpinned: automatic again');
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_unpin_ai_model_route(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_unpin_ai_model_route(text) TO authenticated;

COMMIT;
