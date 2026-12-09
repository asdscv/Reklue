-- ============================================================================
-- admin_activity_analysis_test.sql — mig 293 의 관리자 활동 분석이 실제 원장을 읽는지.
--
--   1. 일반 사용자는 두 RPC 모두 거절된다.
--   2. 운영진(관리자·analytics_internal_accounts)은 기본에서 빠지고, include_internal 로만 보인다.
--   3. 기능별 사용자 수·퍼널·유입원·사용자 목록·타임라인이 넣은 행과 맞는다.
-- Runs in a txn and ROLLBACKs.
-- ============================================================================
\set ON_ERROR_STOP on
\set adm '''d2930000-0000-0000-0000-0000000000a1'''
\set u1  '''d2930000-0000-0000-0000-0000000000b1'''
\set u2  '''d2930000-0000-0000-0000-0000000000b2'''
\set ops '''d2930000-0000-0000-0000-0000000000c1'''
\set dk  '''d2930000-0000-0000-0000-0000000000d1'''

BEGIN;
SET session_replication_role = replica;
INSERT INTO auth.users (id) VALUES (:adm),(:u1),(:u2),(:ops) ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, role, display_name, created_at, attribution) VALUES
  (:adm,'admin','t293 관리자', now() - interval '100 days', NULL),
  (:u1,'user','t293 검색으로 온 사람', now() - interval '10 days',
     '{"referrer":"https://www.google.com/","landing_path":"/vocabulary/jlpt-n5"}'),
  (:u2,'user','t293 광고로 온 사람', now() - interval '3 days',
     '{"utm_source":"Instagram","landing_path":"/landing"}'),
  (:ops,'user','t293 운영 테스트 계정', now() - interval '5 days', NULL)
  ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role, display_name = EXCLUDED.display_name,
    created_at = EXCLUDED.created_at, attribution = EXCLUDED.attribution;
INSERT INTO analytics_internal_accounts (user_id, reason) VALUES (:ops, 'QA');

INSERT INTO decks (id, user_id, name, created_at) VALUES (:dk, :u1, 'n5', now() - interval '10 days');
-- u1: 가입 당일 학습, 8일 뒤에도 학습(7일 뒤 재학습), 두뇌 게임 1판
INSERT INTO study_sessions (user_id, deck_id, study_mode, cards_studied, started_at, completed_at) VALUES
  (:u1, :dk, 'srs', 20, now() - interval '10 days' + interval '5 minutes', now() - interval '10 days' + interval '10 minutes'),
  (:u1, :dk, 'srs', 15, now() - interval '2 days', now() - interval '2 days');
INSERT INTO analytics_events (user_id, category, action, label, value, created_at) VALUES
  (:u1, 'brain', 'round_end', 'n-back:time', 30, now() - interval '1 day'),
  (:u1, 'funnel', 'checkout_started', NULL, NULL, now() - interval '1 day'),
  (:ops, 'brain', 'round_end', 'n-back:time', 10, now() - interval '1 day');
-- u2: 화면만 열고 학습은 안 함
INSERT INTO page_views (viewer_id, page_path, session_id, created_at) VALUES
  (:u2, '/dashboard', 's-u2', now() - interval '3 days');
SET session_replication_role = DEFAULT;

-- ═══ 1) 일반 사용자는 거절 ═════════════════════════════════════════════════
SELECT set_config('request.jwt.claim.role','authenticated',false);
SELECT set_config('request.jwt.claim.sub','d2930000-0000-0000-0000-0000000000b1',false);
DO $$
BEGIN
  BEGIN PERFORM public.admin_activity_report('{}'); RAISE EXCEPTION 'plain user read the report';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.admin_user_activity('d2930000-0000-0000-0000-0000000000b1');
    RAISE EXCEPTION 'plain user read a timeline';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- ═══ 2·3) 관리자 ═══════════════════════════════════════════════════════════
SELECT set_config('request.jwt.claim.sub','d2930000-0000-0000-0000-0000000000a1',false);
DO $$
DECLARE r jsonb; f jsonb; u jsonb; t jsonb; ri jsonb;
BEGIN
  r := public.admin_activity_report(jsonb_build_object('end', now() - interval '1 hour', 'start', now() - interval '30 days', 'timezone', 'Asia/Seoul'));

  -- 운영진 제외: 가입 2명(u1,u2), ops·admin 은 안 셈
  ASSERT (r->'summary'->>'signups')::int = 2, format('signups=%s', r->'summary'->>'signups');
  ASSERT (r->'summary'->>'learners')::int = 1, format('learners=%s (u1 만 학습)', r->'summary'->>'learners');
  ASSERT (r->'summary'->>'active_users')::int = 2, format('active=%s (u1 학습 + u2 방문)', r->'summary'->>'active_users');

  -- 기능별: brain 사용자는 u1 하나(ops 제외)
  SELECT x INTO f FROM jsonb_array_elements(r->'features') x WHERE x->>'feature' = 'brain';
  ASSERT (f->>'users')::int = 1, format('brain users=%s', f->>'users');
  SELECT x INTO f FROM jsonb_array_elements(r->'features') x WHERE x->>'feature' = 'flashcard';
  ASSERT (f->>'amount')::int = 35, format('cards studied=%s', f->>'amount');

  -- 퍼널
  ASSERT (r->'funnel'->>'signed_up')::int = 2, 'funnel signed_up';
  ASSERT (r->'funnel'->>'made_deck')::int = 1, 'funnel made_deck';
  ASSERT (r->'funnel'->>'first_learning')::int = 1, 'funnel first_learning';
  ASSERT (r->'funnel'->>'returned_later')::int = 1, 'funnel returned_later (u1)';
  ASSERT (r->'funnel'->>'learned_after_7d')::int = 1, 'funnel learned_after_7d (u1, 8일 뒤)';
  ASSERT (r->'funnel'->>'checkout_started')::int = 1, 'funnel checkout';
  ASSERT (r->'funnel'->>'paid')::int = 0, 'funnel paid';
  ASSERT (r->'funnel'->>'median_minutes_to_first_learning')::numeric BETWEEN 9 AND 11,
    format('median minutes=%s', r->'funnel'->>'median_minutes_to_first_learning');

  -- 유입원
  ASSERT EXISTS (SELECT 1 FROM jsonb_array_elements(r->'sources') x
                  WHERE x->>'source' = 'search:google.com' AND (x->>'activated')::int = 1), format('sources=%s', r->'sources');
  ASSERT EXISTS (SELECT 1 FROM jsonb_array_elements(r->'sources') x
                  WHERE x->>'source' = 'utm:instagram' AND (x->>'activated')::int = 0), 'utm source lowercased';

  -- 사용자 목록: 운영진 없음, u1 의 기능별 숫자
  ASSERT NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r->'users') x
                      WHERE x->>'id' IN ('d2930000-0000-0000-0000-0000000000c1','d2930000-0000-0000-0000-0000000000a1')),
    'internal accounts excluded from list';
  SELECT x INTO u FROM jsonb_array_elements(r->'users') x WHERE x->>'id' = 'd2930000-0000-0000-0000-0000000000b1';
  ASSERT (u->>'flashcard')::int = 2 AND (u->>'brain')::int = 1 AND (u->>'cards_studied')::int = 35,
    format('u1 row=%s', u);
  ASSERT u->>'last_active_at' IS NOT NULL, 'last_active_at present';

  -- 기능 필터: brain 만 쓴 사람
  r := public.admin_activity_report(jsonb_build_object('end', now() - interval '1 hour', 'start', now() - interval '30 days', 'feature', 'brain'));
  ASSERT (r->>'users_total')::int = 1, format('brain filter total=%s', r->>'users_total');

  -- include_internal
  ri := public.admin_activity_report(jsonb_build_object('end', now() - interval '1 hour', 'start', now() - interval '30 days', 'include_internal', true));
  SELECT x INTO f FROM jsonb_array_elements(ri->'features') x WHERE x->>'feature' = 'brain';
  ASSERT (f->>'users')::int = 2, 'include_internal counts ops';

  -- 잘못된 필터
  BEGIN PERFORM public.admin_activity_report('{"sort":"drop table"}'); RAISE EXCEPTION 'bad sort accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Invalid activity filters' THEN RAISE; END IF;
  END;

  -- 타임라인
  t := public.admin_user_activity('d2930000-0000-0000-0000-0000000000b1', 'Asia/Seoul');
  ASSERT t->'profile'->>'source' = 'search:google.com', 'timeline source';
  ASSERT jsonb_array_length(t->'timeline') = 4, format('timeline len=%s (deck+2 study+brain)', jsonb_array_length(t->'timeline'));
  ASSERT t->'timeline'->0->>'feature' = 'brain', 'timeline newest first';
END $$;

ROLLBACK;
