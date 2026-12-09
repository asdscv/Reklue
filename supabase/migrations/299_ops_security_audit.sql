-- 299: 권한 노출 자가 점검(ops_security_audit) — service_role 만 실행.
--
-- 298 에서 막은 구멍(공개 키로 이메일을 내주던 get_reminder_targets)은 «새 함수에 anon EXECUTE 가
-- 기본으로 붙는» Supabase 기본 권한 때문에 생겼다. 함수가 늘 때마다 같은 구멍이 다시 생길 수 있으니,
-- 바깥 감시(ops-watchdog)가 엣지 함수 ops-audit 을 거쳐 한 시간마다 이 함수를 부르고, 새로 열린 것이
-- 있으면 디스코드 #reklue-장애알림 으로 알린다. 읽기만 한다(아무것도 바꾸지 않음).
--
-- 돌려주는 것(전부 public 스키마):
--   tables_without_rls      RLS 가 꺼진 표 중 anon·authenticated 가 읽거나 쓸 수 있는 것
--   views_bypassing_rls     security_invoker 가 아닌 뷰 중 anon 이 읽을 수 있는 것(RLS 우회)
--   exposed_functions       anon 이 실행할 수 있는 SECURITY DEFINER 함수 중 본문에 관리자·본인 확인이 안 보이는 것
--   exposed_pii_functions   위 함수 중 본문이 auth.users·email·phone 을 건드리는 것(가장 위험)
--   public_write_policies   anon/public 에게 조건 없이(true) 쓰기를 허용한 RLS 정책

CREATE OR REPLACE FUNCTION public.ops_security_audit()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  WITH rel AS (
    SELECT c.oid, c.relname, c.relkind, c.relrowsecurity AS rls,
      has_table_privilege('anon', c.oid, 'SELECT') AS anon_read,
      (has_table_privilege('anon', c.oid, 'INSERT') OR has_table_privilege('anon', c.oid, 'UPDATE')
        OR has_table_privilege('anon', c.oid, 'DELETE')) AS anon_write,
      has_table_privilege('authenticated', c.oid, 'SELECT') AS auth_read,
      COALESCE((SELECT bool_or(o.option_value = 'true') FROM pg_options_to_table(c.reloptions) o
                WHERE o.option_name = 'security_invoker'), false) AS invoker
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm')
  ), fn AS (
    SELECT p.proname, p.prosrc
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.prosecdef
      AND has_function_privilege('anon', p.oid, 'EXECUTE')
      AND pg_get_function_result(p.oid) NOT IN ('trigger', 'event_trigger')
      AND p.prosrc !~* 'is_admin\s*\(|auth\.uid\s*\(|auth\.role\s*\(|auth\.jwt\s*\(|request\.jwt'
  )
  SELECT jsonb_build_object(
    'checked_at', now(),
    'tables_without_rls', COALESCE((SELECT jsonb_agg(relname ORDER BY relname) FROM rel
        WHERE relkind IN ('r', 'p') AND NOT rls AND (anon_read OR anon_write OR auth_read)), '[]'::jsonb),
    'views_bypassing_rls', COALESCE((SELECT jsonb_agg(relname ORDER BY relname) FROM rel
        WHERE relkind IN ('v', 'm') AND NOT invoker AND anon_read), '[]'::jsonb),
    'exposed_functions', COALESCE((SELECT jsonb_agg(DISTINCT proname) FROM fn), '[]'::jsonb),
    'exposed_pii_functions', COALESCE((SELECT jsonb_agg(DISTINCT proname) FROM fn
        WHERE prosrc ~* 'auth\.users|\memail\M|\mphone\M'), '[]'::jsonb),
    'public_write_policies', COALESCE((SELECT jsonb_agg(tablename || '.' || policyname ORDER BY tablename)
        FROM pg_policies WHERE schemaname = 'public' AND roles && ARRAY['anon', 'public']::name[]
          AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
          AND (COALESCE(qual, '') = 'true' OR COALESCE(with_check, '') = 'true')), '[]'::jsonb)
  );
$$;

REVOKE ALL ON FUNCTION public.ops_security_audit() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ops_security_audit() TO service_role;
