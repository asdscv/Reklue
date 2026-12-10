-- 300: _entitlement(uuid, text) 실행 권한 회수 — 299 자가 점검이 찾은 것.
--
-- 공개 키로 아무 사용자 ID 를 넣으면 관리자는 2000000000, 그 밖은 요금제 한도를 돌려줬다.
-- get_leaderboard 가 사용자 ID 를 공개하므로 둘을 엮으면 관리자 계정을 골라낼 수 있었다(표적 공격).
-- 호출처는 SECURITY DEFINER 함수(_enforce_row_limit 등) 안뿐 — 앱·엣지 함수·RLS 정책·INVOKER 함수에서
-- 직접 부르지 않음을 운영 DB 에서 확인했다. 되돌리려면 GRANT EXECUTE … TO anon, authenticated.

REVOKE EXECUTE ON FUNCTION public._entitlement(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public._entitlement(uuid, text) TO service_role;
