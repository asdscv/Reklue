-- ============================================================================
-- 294 — 유입 분석에 «AI 답변» 유입원
--
-- ChatGPT·Perplexity·Claude·Gemini·Copilot 이 답변에 링크를 달면 리퍼러가 그 도메인으로
-- 오거나(브라우저), ChatGPT 검색처럼 utm_source=chatgpt.com 을 붙여 온다. 지금까지는 둘 다
-- 'other'/'direct' 에 섞여 GEO(생성형 검색 최적화)가 효과가 있는지 볼 수 없었다.
-- 289 의 _admin_traffic_rows 에서 source CASE 에 'ai' 한 갈래만 더한다(검색보다 먼저 —
-- gemini.google.com 이 google.* 검색 규칙에 먹히지 않도록). 나머지는 289 와 같다.
-- ============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE OR REPLACE FUNCTION public._admin_traffic_rows() RETURNS TABLE (
 id uuid, kind text, created_at timestamptz, page_path text, title text,
 viewer_id uuid, session_id text, account_name text, hostname text, environment text,
 user_agent text, referrer text, referrer_domain text, source text, device text,
 viewport_width integer, utm_source text, utm_medium text, utm_campaign text,
 duration_ms integer, scroll_percent integer, country text, asn bigint,
 verified_bot boolean, response_status integer, classification text, evidence text
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 WITH observations AS (
  SELECT p.id,'page'::text kind,p.created_at,p.page_path,NULL::text title,p.viewer_id,p.session_id,
   p.tracking_hostname hostname,p.tracking_user_agent user_agent,p.automation_hint,p.referrer,p.referrer_domain,
   p.referrer_category,p.device_type,p.viewport_width,p.utm_source,p.utm_medium,p.utm_campaign,
   NULL::integer duration_ms,NULL::integer scroll_percent,NULL::text country,NULL::bigint asn,
   NULL::boolean verified_bot,NULL::integer response_status FROM public.page_views p
  UNION ALL
  SELECT c.id,'content',c.created_at,'/insight/'||t.slug,t.title,c.viewer_id,c.session_id,
   c.tracking_hostname,c.tracking_user_agent,c.automation_hint,c.referrer,c.referrer_domain,
   c.referrer_category,c.device_type,c.viewport_width,c.utm_source,c.utm_medium,c.utm_campaign,
   c.view_duration_ms,c.scroll_depth_percent,NULL,NULL,NULL,NULL
   FROM public.content_views c LEFT JOIN public.contents t ON t.id=c.content_id
  UNION ALL
  SELECT r.id,'request',r.created_at,r.page_path,NULL,NULL,NULL,r.hostname,r.user_agent,NULL,
   r.referrer,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,r.country,r.asn,r.verified_bot,r.response_status
   FROM public.analytics_http_requests r
 ), contextual AS (
  SELECT o.*,public._traffic_environment(o.hostname) env,coalesce(p.display_name,'') account_name,
   p.role='admin' is_admin,a.reason internal_reason,n.classification override_class,n.reason override_reason,
   public._traffic_is_bot(o.user_agent) OR coalesce(o.automation_hint,false) OR coalesce(o.verified_bot,false) is_bot
  FROM observations o LEFT JOIN public.profiles p ON p.id=o.viewer_id
  LEFT JOIN public.analytics_internal_accounts a ON a.user_id=o.viewer_id
  LEFT JOIN public.analytics_visit_annotations n ON n.kind=o.kind AND n.event_id=o.id
 )
 SELECT c.id,c.kind,c.created_at,c.page_path,c.title,c.viewer_id,c.session_id,c.account_name,
  c.hostname,c.env,c.user_agent,c.referrer,
  coalesce(nullif(c.referrer_domain,''),substring(c.referrer from '^https?://([^/:]+)')),
  CASE WHEN c.referrer ~* '^https?://accounts\.google\.' THEN 'authentication'
    WHEN c.referrer ~* '^https?://(localhost|127\.0\.0\.1)(:|/|$)' THEN 'development'
    WHEN c.referrer ~* '^https?://(www\.)?(reklue\.com|reeeeecallstudy\.xyz)(/|$)' THEN 'internal'
    WHEN c.referrer ~* '^https?://([^/]+\.)?(chatgpt\.com|chat\.openai\.com|perplexity\.ai|claude\.ai|gemini\.google\.com|copilot\.microsoft\.com|you\.com|phind\.com)(/|$)'
      OR c.utm_source ~* '^(chatgpt\.com|chatgpt|openai|perplexity|claude|gemini|copilot)$' THEN 'ai'
    WHEN c.referrer ~* '^https?://([^/]+\.)?(google\.[a-z.]+|bing\.com|search\.yahoo\.com|duckduckgo\.com|search\.naver\.com|search\.daum\.net|ecosia\.org)(/|$)' THEN 'search'
    WHEN c.referrer ~* '^https?://([^/]+\.)?(facebook\.com|instagram\.com|twitter\.com|x\.com|t\.co|reddit\.com|youtube\.com|tiktok\.com|linkedin\.com)(/|$)' THEN 'social'
    ELSE coalesce(nullif(c.referrer_category,''),CASE WHEN nullif(c.referrer,'') IS NULL THEN 'direct' ELSE 'other' END) END,
  coalesce(c.device_type,CASE WHEN c.user_agent ~* 'ipad|tablet' THEN 'tablet'
    WHEN c.user_agent ~* 'mobile|android|iphone' THEN 'mobile' ELSE 'unknown' END),
  c.viewport_width,c.utm_source,c.utm_medium,c.utm_campaign,c.duration_ms,c.scroll_percent,
  c.country,c.asn,c.verified_bot,c.response_status,
  coalesce(c.override_class,CASE WHEN c.is_admin OR c.internal_reason IS NOT NULL OR c.env IN ('development','preview')
      OR c.referrer ~* '^https?://(localhost|127\.0\.0\.1)(:|/|$)' THEN 'internal'
    WHEN c.is_bot THEN 'bot'
    WHEN c.env='production' AND nullif(c.user_agent,'') IS NOT NULL THEN 'external' ELSE 'unknown' END),
  coalesce(c.override_reason,CASE WHEN c.is_admin THEN 'admin_account'
    WHEN c.internal_reason IS NOT NULL THEN c.internal_reason
    WHEN c.env IN ('development','preview') THEN 'non_production_hostname'
    WHEN c.referrer ~* '^https?://(localhost|127\.0\.0\.1)(:|/|$)' THEN 'local_referrer'
    WHEN c.verified_bot THEN 'edge_verified_bot'
    WHEN c.automation_hint THEN 'browser_automation'
    WHEN public._traffic_is_bot(c.user_agent) THEN 'known_bot_user_agent'
    WHEN c.env='production' AND nullif(c.user_agent,'') IS NOT NULL THEN 'no_known_automation_signal'
    ELSE 'missing_historical_context' END)
 FROM contextual c
$$;
REVOKE ALL ON FUNCTION public._admin_traffic_rows() FROM PUBLIC,anon,authenticated;
COMMIT;
