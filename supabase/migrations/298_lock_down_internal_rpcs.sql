-- 298: 공개 키(anon)로 부를 수 있던 내부용 SECURITY DEFINER 함수 4개의 실행 권한 회수.
--
-- 배경 (2026-12-10 운영 점검): Supabase 는 새 함수에 기본으로 anon·authenticated EXECUTE 를
-- 주고(097 참고), PostgREST 는 그 함수를 /rest/v1/rpc/<이름> 으로 연다. 공개 키는 웹 번들에
-- 들어 있으니 «누구나» 아래 함수를 부를 수 있었다.
--
--   get_reminder_targets()  — auth.users.email·이름·사용자 ID 를 리마인더 켠 사용자 전원만큼 돌려줌.
--                             공개 키로 HTTP 200 확인(개인정보 유출). 호출처는 워커의 리마인더 발송
--                             (worker-modules/reminder-sender.js) 하나이고 service_role 키를 쓴다.
--   _record_funnel(uuid,…)  — 아무 사용자 ID 로 analytics_events 를 써 넣을 수 있음(데이터 오염).
--   _effective_tier(uuid)   — 아무 사용자의 구독 등급을 알아낼 수 있음.
--   _quiz_run_tally(uuid)   — 아무 퀴즈 실행의 채점 집계를 볼 수 있음.
--
-- 앞의 _ 함수 셋은 다른 SECURITY DEFINER 함수(소유자 권한) 안에서만 불린다 — 앱 코드·엣지 함수·
-- RLS 정책·일반(INVOKER) 함수 어디에서도 직접 부르지 않음을 운영 DB 에서 확인했다. 그래서 회수해도
-- 동작은 그대로다. 되돌리려면 GRANT EXECUTE … TO anon, authenticated.

REVOKE EXECUTE ON FUNCTION public.get_reminder_targets() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_reminder_targets() TO service_role;

REVOKE EXECUTE ON FUNCTION public._record_funnel(uuid, text, text, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._record_funnel(uuid, text, text, numeric) TO service_role;

REVOKE EXECUTE ON FUNCTION public._effective_tier(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._effective_tier(uuid) TO service_role;

REVOKE EXECUTE ON FUNCTION public._quiz_run_tally(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._quiz_run_tally(uuid) TO service_role;
