-- ============================================================================
-- 293 — 관리자 «활동 분석»: 가입한 사람이 실제로 무엇을 하는지
--
-- 지금까지 관리자 화면에는 «방문(트래픽)»과 «DAU/MAU 숫자»는 있었지만, 그 사이가
-- 비어 있었다.
--   • 271 이 가입 → 첫 덱 → 첫 학습 → 결제 퍼널 이벤트를 서버 트리거로 쌓고
--     profiles.attribution(첫 접점) 도 남기지만, 이를 읽는 화면이 없었다.
--   • 사용자 목록에는 이름·가입일만 있고 «마지막 활동»·«무슨 기능을 쓰는지»가 없다.
--   • 기능별(플래시카드/퀴즈/두뇌 게임/AI 생성/학습 목표) 사용자 수를 볼 곳이 없다.
--
-- 그래서 흩어진 활동 기록을 한 줄 모양(user_id, at, feature, detail, amount)으로
-- 모으는 내부 함수 하나와, 그것을 읽는 관리자 RPC 둘을 둔다.
--   admin_activity_report(filters)  — 요약·일별·기능별·퍼널·유입원·주간 코호트·사용자 목록
--   admin_user_activity(user_id)    — 한 사람의 타임라인
--
-- 새 기록 테이블·트리거·클라이언트 이벤트는 만들지 않는다. 이미 쌓이는 원장만 읽는다.
-- 운영진(관리자 역할 + analytics_internal_accounts)은 기본적으로 뺀다 — 289 와 같은 기준.
-- ============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';

-- ─── 활동 원장 한 줄 모양 ────────────────────────────────────────────────────
-- feature:
--   flashcard     study_sessions        (detail=study_mode, amount=cards_studied)
--   quiz          quiz_runs             (detail=status,     amount=answered_count)
--   brain         analytics_events brain(detail=label/action, amount=trials)
--   ai_generate   ai_generation_jobs    (detail=generated/refunded, amount=cards)
--   learning      learning_usage_daily  (amount=attempts; 날짜 단위 기록이라 UTC 자정으로 찍힌다)
--   deck_created  decks
--   content_read  content_views (로그인 상태로 읽은 글)
--   visit         page_views    (로그인 상태로 연 화면)
CREATE OR REPLACE FUNCTION public._admin_activity_events(p_start timestamptz, p_end timestamptz)
RETURNS TABLE (user_id uuid, at timestamptz, feature text, detail text, amount numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT s.user_id, s.completed_at, 'flashcard', s.study_mode, s.cards_studied::numeric
    FROM public.study_sessions s WHERE s.completed_at >= p_start AND s.completed_at < p_end
  UNION ALL
  SELECT q.user_id, q.started_at, 'quiz', q.status, q.answered_count::numeric
    FROM public.quiz_runs q WHERE q.started_at >= p_start AND q.started_at < p_end
  UNION ALL
  SELECT e.user_id, e.created_at, 'brain', coalesce(e.label, e.action), e.value
    FROM public.analytics_events e
   WHERE e.category = 'brain' AND e.action IN ('round_end','training_done') AND e.user_id IS NOT NULL
     AND e.created_at >= p_start AND e.created_at < p_end
  UNION ALL
  SELECT j.user_id, j.created_at, 'ai_generate',
         CASE WHEN j.refunded THEN 'refunded' ELSE 'generated' END,
         (j.free_cards + j.paid_cards)::numeric
    FROM public.ai_generation_jobs j WHERE j.created_at >= p_start AND j.created_at < p_end
  UNION ALL
  SELECT l.user_id, (l.usage_date::timestamp AT TIME ZONE 'UTC'), 'learning', NULL, l.attempts::numeric
    FROM public.learning_usage_daily l
   WHERE l.attempts > 0
     AND (l.usage_date::timestamp AT TIME ZONE 'UTC') >= p_start
     AND (l.usage_date::timestamp AT TIME ZONE 'UTC') < p_end
  UNION ALL
  SELECT d.user_id, d.created_at, 'deck_created', NULL, NULL
    FROM public.decks d WHERE d.created_at >= p_start AND d.created_at < p_end
  UNION ALL
  SELECT c.viewer_id, c.created_at, 'content_read', NULL, NULL
    FROM public.content_views c
   WHERE c.viewer_id IS NOT NULL AND c.created_at >= p_start AND c.created_at < p_end
  UNION ALL
  SELECT p.viewer_id, p.created_at, 'visit', p.page_path, NULL
    FROM public.page_views p
   WHERE p.viewer_id IS NOT NULL AND p.created_at >= p_start AND p.created_at < p_end
$$;
REVOKE ALL ON FUNCTION public._admin_activity_events(timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;

-- 학습으로 치는 기능(방문·글 읽기·덱 만들기는 «학습»이 아니다).
CREATE OR REPLACE FUNCTION public._admin_is_learning_feature(p_feature text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT p_feature IN ('flashcard','quiz','brain','learning','ai_generate')
$$;
REVOKE ALL ON FUNCTION public._admin_is_learning_feature(text) FROM PUBLIC, anon, authenticated;

-- 첫 접점 유입원 한 단어로. utm_source > 외부 referrer 도메인 > direct.
CREATE OR REPLACE FUNCTION public._admin_signup_source(p_attr jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN p_attr IS NULL THEN 'unknown'
    WHEN lower(coalesce(p_attr->>'utm_source','')) ~ '^(chatgpt\.com|chatgpt|openai|perplexity|claude|gemini|copilot)$'
      THEN 'ai:' || lower(left(p_attr->>'utm_source', 60))
    WHEN nullif(p_attr->>'utm_source','') IS NOT NULL THEN 'utm:' || lower(left(p_attr->>'utm_source', 60))
    WHEN nullif(p_attr->>'gclid','') IS NOT NULL THEN 'utm:google_ads'
    WHEN nullif(p_attr->>'fbclid','') IS NOT NULL THEN 'utm:meta_ads'
    WHEN coalesce(p_attr->>'referrer','') ~* '^https?://([^/]+\.)?(google\.[a-z.]+|bing\.com|search\.naver\.com|search\.daum\.net|duckduckgo\.com|search\.yahoo\.com|ecosia\.org)(/|$)'
      THEN 'search:' || lower(substring(p_attr->>'referrer' from '^https?://(?:www\.)?([^/:]+)'))
    WHEN coalesce(p_attr->>'referrer','') ~* '^https?://([^/]+\.)?(chatgpt\.com|chat\.openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com)(/|$)'
      THEN 'ai:' || lower(substring(p_attr->>'referrer' from '^https?://(?:www\.)?([^/:]+)'))
    WHEN coalesce(p_attr->>'referrer','') ~* '^https?://(www\.)?(reklue\.com|reeeeecallstudy\.xyz|accounts\.google\.)' THEN 'direct'
    WHEN nullif(p_attr->>'referrer','') IS NOT NULL
      THEN 'referral:' || lower(substring(p_attr->>'referrer' from '^https?://(?:www\.)?([^/:]+)'))
    ELSE 'direct' END
$$;
REVOKE ALL ON FUNCTION public._admin_signup_source(jsonb) FROM PUBLIC, anon, authenticated;

-- ─── 전체 보고서 ─────────────────────────────────────────────────────────────
-- p_filters: start, end, timezone, include_internal(bool), feature('all'|기능),
--            search(이름·id 앞자리), sort(last_active|active_days|events|signup), offset, limit
CREATE OR REPLACE FUNCTION public.admin_activity_report(p_filters jsonb DEFAULT '{}')
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_start timestamptz := coalesce((p_filters->>'start')::timestamptz, now() - interval '30 days');
  v_end   timestamptz := least(coalesce((p_filters->>'end')::timestamptz, now()), now());
  v_zone  text := coalesce(nullif(p_filters->>'timezone',''), 'UTC');
  v_internal boolean := coalesce((p_filters->>'include_internal')::boolean, false);
  v_feature text := coalesce(nullif(p_filters->>'feature',''), 'all');
  v_search text := lower(left(coalesce(p_filters->>'search',''), 100));
  v_sort text := coalesce(nullif(p_filters->>'sort',''), 'last_active');
  v_offset int := coalesce((p_filters->>'offset')::int, 0);
  v_limit int := coalesce((p_filters->>'limit')::int, 50);
  v_cohort_end timestamptz;
  v_result jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  IF v_end <= v_start OR v_end - v_start > interval '3 years'
     OR v_limit NOT BETWEEN 1 AND 500 OR v_offset < 0
     OR v_sort NOT IN ('last_active','active_days','events','signup')
     OR v_feature NOT IN ('all','flashcard','quiz','brain','ai_generate','learning','deck_created','content_read','visit')
     OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = v_zone) THEN
    RAISE EXCEPTION 'Invalid activity filters';
  END IF;
  -- 코호트는 보고 기간 끝 주(월요일 시작)에서 8주를 거슬러 올라간다.
  v_cohort_end := (date_trunc('week', v_end AT TIME ZONE v_zone) + interval '1 week') AT TIME ZONE v_zone;

  WITH people AS MATERIALIZED (
    SELECT p.id, p.display_name, p.created_at, p.role, p.user_status, p.attribution,
           (p.role = 'admin' OR a.user_id IS NOT NULL) AS is_internal,
           public._admin_signup_source(p.attribution) AS source
      FROM public.profiles p
      LEFT JOIN public.analytics_internal_accounts a ON a.user_id = p.id
  ), counted AS MATERIALIZED (
    SELECT * FROM people WHERE v_internal OR NOT is_internal
  ), allev AS MATERIALIZED (    -- 전 기간 활동을 한 번만 읽는다(초기 서비스 규모 전제)
    SELECT e.*, (e.at AT TIME ZONE v_zone)::date AS day
      FROM public._admin_activity_events('-infinity', now()) e
      JOIN counted c ON c.id = e.user_id
  ), ev AS MATERIALIZED (       -- 보고 기간 + 코호트 8주
    SELECT * FROM allev
     WHERE at >= least(v_start, v_cohort_end - interval '8 weeks') AND at < greatest(v_end, v_cohort_end)
  ), period AS MATERIALIZED (
    SELECT * FROM allev WHERE at >= v_start AND at < v_end
  ), last_seen AS MATERIALIZED (  -- 기간과 상관없는 마지막 활동(방문 포함 / 학습만)
    SELECT user_id, max(at) AS last_active_at,
           max(at) FILTER (WHERE public._admin_is_learning_feature(feature)) AS last_learning_at
      FROM allev GROUP BY user_id
  ), signups AS MATERIALIZED (
    SELECT c.* FROM counted c WHERE c.created_at >= v_start AND c.created_at < v_end
  ), firsts AS MATERIALIZED (     -- 가입 코호트 각자의 «처음» (전 기간)
    SELECT s.id,
      EXISTS (SELECT 1 FROM public.decks d WHERE d.user_id = s.id) AS made_deck,
      (SELECT min(e.at) FROM allev e
        WHERE e.user_id = s.id AND e.at >= s.created_at AND public._admin_is_learning_feature(e.feature)) AS first_learning_at,
      EXISTS (SELECT 1 FROM allev e
        WHERE e.user_id = s.id AND e.feature <> 'visit'
          AND e.day > (s.created_at AT TIME ZONE v_zone)::date) AS returned_later,
      EXISTS (SELECT 1 FROM allev e
        WHERE e.user_id = s.id AND e.at >= s.created_at + interval '7 days'
          AND public._admin_is_learning_feature(e.feature)) AS learned_after_7d,
      EXISTS (SELECT 1 FROM public.analytics_events f WHERE f.user_id = s.id AND f.category = 'funnel' AND f.action = 'checkout_started') AS checkout,
      EXISTS (SELECT 1 FROM public.analytics_events f WHERE f.user_id = s.id AND f.category = 'funnel' AND f.action = 'purchase_completed') AS paid
    FROM signups s
  ), per_user AS MATERIALIZED (
    SELECT c.id, c.display_name, c.created_at, c.role, c.user_status, c.is_internal, c.source,
      l.last_active_at, l.last_learning_at,
      count(DISTINCT p.day) FILTER (WHERE p.user_id IS NOT NULL) AS active_days,
      count(p.user_id) FILTER (WHERE p.feature <> 'visit') AS events,
      count(p.user_id) FILTER (WHERE p.feature = 'visit') AS visits,
      count(p.user_id) FILTER (WHERE p.feature = 'flashcard') AS flashcard,
      coalesce(sum(p.amount) FILTER (WHERE p.feature = 'flashcard'), 0) AS cards_studied,
      count(p.user_id) FILTER (WHERE p.feature = 'quiz') AS quiz,
      count(p.user_id) FILTER (WHERE p.feature = 'brain') AS brain,
      count(p.user_id) FILTER (WHERE p.feature = 'ai_generate') AS ai_generate,
      count(p.user_id) FILTER (WHERE p.feature = 'learning') AS learning,
      count(p.user_id) FILTER (WHERE p.feature = 'deck_created') AS deck_created,
      count(p.user_id) FILTER (WHERE p.feature = 'content_read') AS content_read
    FROM counted c
    LEFT JOIN period p ON p.user_id = c.id
    LEFT JOIN last_seen l ON l.user_id = c.id
    WHERE (v_search = '' OR position(v_search IN lower(coalesce(c.display_name,''))) > 0
           OR c.id::text LIKE v_search || '%')
    GROUP BY c.id, c.display_name, c.created_at, c.role, c.user_status, c.is_internal, c.source,
             l.last_active_at, l.last_learning_at
  ), listed AS MATERIALIZED (
    SELECT * FROM per_user u
     WHERE v_feature = 'all' AND (u.active_days > 0 OR u.created_at >= v_start)
        OR v_feature <> 'all' AND (CASE v_feature
             WHEN 'flashcard' THEN u.flashcard WHEN 'quiz' THEN u.quiz WHEN 'brain' THEN u.brain
             WHEN 'ai_generate' THEN u.ai_generate WHEN 'learning' THEN u.learning
             WHEN 'deck_created' THEN u.deck_created WHEN 'content_read' THEN u.content_read
             ELSE u.visits END) > 0
  ), cohort_people AS MATERIALIZED (
    SELECT c.id, date_trunc('week', c.created_at AT TIME ZONE v_zone)::date AS cohort_week
      FROM counted c
     WHERE c.created_at >= v_cohort_end - interval '8 weeks' AND c.created_at < v_cohort_end
  ), cohort_activity AS (
    SELECT cp.cohort_week,
           ((date_trunc('week', e.day::timestamp)::date - cp.cohort_week) / 7) AS week_no,
           count(DISTINCT cp.id) AS users
      FROM cohort_people cp
      JOIN ev e ON e.user_id = cp.id AND e.feature <> 'visit'
     GROUP BY 1, 2
  )
  SELECT jsonb_build_object(
    'start', v_start, 'end', v_end, 'timezone', v_zone, 'include_internal', v_internal,
    'summary', (SELECT jsonb_build_object(
        'active_users',   (SELECT count(DISTINCT user_id) FROM period),
        'learners',       (SELECT count(DISTINCT user_id) FROM period WHERE public._admin_is_learning_feature(feature)),
        'signups',        (SELECT count(*) FROM signups),
        'activated',      (SELECT count(*) FROM firsts WHERE first_learning_at IS NOT NULL),
        'learning_events',(SELECT count(*) FROM period WHERE public._admin_is_learning_feature(feature)),
        'avg_active_days',(SELECT round(avg(active_days)::numeric, 1) FROM per_user WHERE active_days > 0),
        'total_users',    (SELECT count(*) FROM counted),
        'dormant_30d',    (SELECT count(*) FROM counted c LEFT JOIN last_seen l ON l.user_id = c.id
                            WHERE c.created_at < now() - interval '30 days'
                              AND (l.last_learning_at IS NULL OR l.last_learning_at < now() - interval '30 days'))
      )),
    'daily', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'date', d.day::date, 'active_users', coalesce(a.active_users, 0), 'learners', coalesce(a.learners, 0),
        'signups', coalesce(s.signups, 0)) ORDER BY d.day)
      FROM generate_series((v_start AT TIME ZONE v_zone)::date::timestamp, ((v_end - interval '1 microsecond') AT TIME ZONE v_zone)::date::timestamp, interval '1 day') AS d(day)
      LEFT JOIN (SELECT day, count(DISTINCT user_id) active_users,
                        count(DISTINCT user_id) FILTER (WHERE public._admin_is_learning_feature(feature)) learners
                   FROM period GROUP BY day) a ON a.day = d.day::date
      LEFT JOIN (SELECT (created_at AT TIME ZONE v_zone)::date AS day, count(*) signups FROM signups GROUP BY 1) s ON s.day = d.day::date
    ), '[]'::jsonb),
    'features', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'feature', feature, 'users', users, 'events', events, 'amount', amount) ORDER BY users DESC, events DESC)
      FROM (SELECT feature, count(DISTINCT user_id) users, count(*) events, coalesce(sum(amount), 0) amount
              FROM period GROUP BY feature) f), '[]'::jsonb),
    'funnel', (SELECT jsonb_build_object(
        'signed_up', count(*),
        'made_deck', count(*) FILTER (WHERE made_deck),
        'first_learning', count(*) FILTER (WHERE first_learning_at IS NOT NULL),
        'returned_later', count(*) FILTER (WHERE returned_later),
        'learned_after_7d', count(*) FILTER (WHERE learned_after_7d),
        'checkout_started', count(*) FILTER (WHERE checkout),
        'paid', count(*) FILTER (WHERE paid),
        'median_minutes_to_first_learning', (
          SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM f.first_learning_at - s.created_at) / 60))::numeric, 1)
            FROM firsts f JOIN signups s ON s.id = f.id WHERE f.first_learning_at IS NOT NULL)
      ) FROM firsts),
    'sources', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'source', source, 'signups', signups, 'activated', activated, 'returned', returned, 'paid', paid)
        ORDER BY signups DESC, source)
      FROM (SELECT s.source, count(*) signups,
                   count(*) FILTER (WHERE f.first_learning_at IS NOT NULL) activated,
                   count(*) FILTER (WHERE f.returned_later) returned,
                   count(*) FILTER (WHERE f.paid) paid
              FROM signups s JOIN firsts f ON f.id = s.id GROUP BY s.source) x), '[]'::jsonb),
    'landing_pages', coalesce((SELECT jsonb_agg(jsonb_build_object('path', path, 'signups', n) ORDER BY n DESC, path)
      FROM (SELECT left(coalesce(nullif(s.attribution->>'landing_path',''), '(unknown)'), 200) path, count(*) n
              FROM signups s GROUP BY 1 ORDER BY 2 DESC LIMIT 15) x), '[]'::jsonb),
    'cohorts', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'week', w.cohort_week, 'size', w.size,
        'retention', (SELECT coalesce(jsonb_agg(coalesce(ca.users, 0) ORDER BY n.week_no), '[]'::jsonb)
                        FROM generate_series(0, 7) AS n(week_no)
                        LEFT JOIN cohort_activity ca ON ca.cohort_week = w.cohort_week AND ca.week_no = n.week_no
                       WHERE w.cohort_week + n.week_no * 7 < (v_cohort_end AT TIME ZONE v_zone)::date))
        ORDER BY w.cohort_week)
      FROM (SELECT cohort_week, count(*) size FROM cohort_people GROUP BY 1) w), '[]'::jsonb),
    'users_total', (SELECT count(*) FROM listed),
    'users', coalesce((SELECT jsonb_agg(to_jsonb(u) - 'sort_key' ORDER BY u.sort_key DESC NULLS LAST, u.id)
      FROM (SELECT l.*, CASE v_sort
                  WHEN 'active_days' THEN lpad(l.active_days::text, 6, '0') || coalesce(l.last_active_at::text, '')
                  WHEN 'events' THEN lpad(l.events::text, 9, '0') || coalesce(l.last_active_at::text, '')
                  WHEN 'signup' THEN l.created_at::text
                  ELSE l.last_active_at::text END AS sort_key
              FROM listed l
             ORDER BY sort_key DESC NULLS LAST, l.id
             OFFSET v_offset LIMIT v_limit) u), '[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END $$;
REVOKE ALL ON FUNCTION public.admin_activity_report(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_activity_report(jsonb) TO authenticated;

-- ─── 한 사람의 타임라인 ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_user_activity(p_user_id uuid, p_timezone text DEFAULT 'UTC', p_limit integer DEFAULT 200)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_zone text := coalesce(nullif(p_timezone,''), 'UTC'); v_result jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin') THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL OR p_limit NOT BETWEEN 1 AND 1000
     OR NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = v_zone) THEN
    RAISE EXCEPTION 'Invalid activity filters';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
    RAISE EXCEPTION 'User not found';
  END IF;

  WITH ev AS MATERIALIZED (
    SELECT * FROM public._admin_activity_events('-infinity', now()) e WHERE e.user_id = p_user_id
  )
  SELECT jsonb_build_object(
    'profile', (SELECT jsonb_build_object(
        'id', p.id, 'display_name', p.display_name, 'created_at', p.created_at, 'role', p.role,
        'user_status', p.user_status, 'is_official', p.is_official,
        'is_internal', (p.role = 'admin' OR EXISTS (SELECT 1 FROM public.analytics_internal_accounts a WHERE a.user_id = p.id)),
        'source', public._admin_signup_source(p.attribution),
        'attribution', p.attribution)
      FROM public.profiles p WHERE p.id = p_user_id),
    'totals', coalesce((SELECT jsonb_agg(jsonb_build_object('feature', feature, 'events', events, 'amount', amount,
        'first_at', first_at, 'last_at', last_at) ORDER BY events DESC)
      FROM (SELECT feature, count(*) events, coalesce(sum(amount), 0) amount, min(at) first_at, max(at) last_at
              FROM ev GROUP BY feature) t), '[]'::jsonb),
    'active_days_90d', (SELECT count(DISTINCT (at AT TIME ZONE v_zone)::date) FROM ev WHERE at >= now() - interval '90 days'),
    'daily_90d', coalesce((SELECT jsonb_agg(jsonb_build_object('date', day, 'events', n, 'learning', l) ORDER BY day)
      FROM (SELECT (at AT TIME ZONE v_zone)::date AS day, count(*) n,
                   count(*) FILTER (WHERE public._admin_is_learning_feature(feature)) l
              FROM ev WHERE at >= now() - interval '90 days' GROUP BY 1) d), '[]'::jsonb),
    'timeline', coalesce((SELECT jsonb_agg(jsonb_build_object('at', at, 'feature', feature, 'detail', detail, 'amount', amount)
        ORDER BY at DESC)
      FROM (SELECT * FROM ev ORDER BY at DESC LIMIT p_limit) t), '[]'::jsonb)
  ) INTO v_result;
  RETURN v_result;
END $$;
REVOKE ALL ON FUNCTION public.admin_user_activity(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_user_activity(uuid, text, integer) TO authenticated;

COMMIT;
