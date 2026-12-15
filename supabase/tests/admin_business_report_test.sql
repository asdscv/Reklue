\set ON_ERROR_STOP on
BEGIN;
SET LOCAL timezone = 'Asia/Seoul';
SET LOCAL session_replication_role = replica;
INSERT INTO auth.users (id) SELECT md5('biz'||i)::uuid FROM generate_series(0,7) i;
INSERT INTO public.profiles (id,role,display_name,created_at,attribution)
SELECT md5('biz'||i)::uuid,CASE WHEN i=0 THEN 'admin' ELSE 'user' END,
  'Private Name'||i,current_date-age,'{"referrer":"https://google.com/secret"}'
FROM (VALUES(0,100),(1,8),(2,20),(3,2),(4,100),(5,1),(6,95),(7,2)) u(i,age);
INSERT INTO public.analytics_internal_accounts(user_id,reason) VALUES(md5('biz7')::uuid,'QA');
INSERT INTO public.analytics_events(user_id,category,action,label,created_at)
SELECT md5('biz'||i)::uuid,'brain','round_end','game',current_date-age
FROM (VALUES(0,1),(1,8),(1,7),(1,1),(1,1),(2,14),(3,1),(4,90),(4,1),(5,0),(7,1)) e(i,age);
INSERT INTO public.page_views(viewer_id,page_path,session_id,created_at)
SELECT md5('biz6')::uuid,'/profile','test'||i,current_date - interval '1 second' FROM generate_series(1,2) i;
SET LOCAL session_replication_role = DEFAULT;
DO $$
BEGIN
  ASSERT NOT has_function_privilege('anon', 'public.admin_business_report(integer)', 'EXECUTE');
END $$;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub',md5('biz1')::uuid::text,true);
DO $$
BEGIN
  BEGIN PERFORM public.admin_business_report(7); RAISE EXCEPTION 'user allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub',md5('biz0')::uuid::text,true);
DO $$
DECLARE r jsonb; c jsonb; b jsonb;
BEGIN
  BEGIN PERFORM public.admin_business_report(8); RAISE EXCEPTION 'invalid days';
  EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
  r := public.admin_business_report(7);
  ASSERT r::text NOT LIKE '%Private%' AND r::text NOT LIKE '%secret%' AND r::text NOT LIKE '%'||md5('biz1')::uuid::text||'%';
  ASSERT (r#>'{current,summary}') @> '{"active_users":4,"learners":3,"signups":2}';
  ASSERT (r#>'{previous,summary}') @> '{"active_users":2,"learners":2}';
  ASSERT (r#>'{current,funnel}') @> '{"first_learning":2,"returned_later":2,"paid":0}';
  b := r#>'{engagement,broad}';
  c := r#>'{engagement,core}';
  ASSERT b#>'{trend,-1}' @> '{"dau":4,"wau":4,"mau":5}';
  ASSERT c#>'{trend,-1}' @> '{"dau":3,"wau":3,"mau":4}';
  ASSERT c @> '{"today":1,"newcomers":1,"retained":1,"lost":1,"existing":1,"frequency":[2,1,0,0]}';
  ASSERT c->'frequency' = '[2,1,0,0]';
  ASSERT r#>'{engagement,overlap}' = '[]';
  ASSERT c#>'{cohorts,0,d1}' = '[1,1]' AND c#>'{cohorts,0,d7}' = '[0,0]';
  ASSERT c#>'{cohorts,1,d7}' = '[1,1]';
  ASSERT b#>'{channels,0}' @> '{"key":"search","current":4,"previous":2}';
  ASSERT jsonb_array_length(public.admin_business_report(90)#>'{previous,daily}') = 90;
  ASSERT public.admin_business_report(30)#>'{engagement,core,current}' = '4';
END $$;
RESET ROLE;
SET LOCAL session_replication_role = replica;
INSERT INTO public.page_views(viewer_id,page_path,session_id,created_at)
SELECT md5('biz2')::uuid,'/profile','overlap'||i,current_date - i FROM generate_series(0,3) i;
SET LOCAL session_replication_role = DEFAULT;
SET LOCAL ROLE authenticated;
DO $$
DECLARE r jsonb := public.admin_business_report(7);
BEGIN
  ASSERT r#>'{engagement,overlap}' = '[{"key":"search","count":1}]';
  ASSERT r#>'{engagement,core,lost}' = '1';
  ASSERT r#>'{engagement,broad,lost}' = '0';
END $$;
ROLLBACK;
