-- ai_model_approval_test.sql — mig 296: a newer model the autopilot will not take is asked for
-- once, can be approved (priced only) or rejected, and an applied one supersedes the rest.
\set ON_ERROR_STOP on
BEGIN;
SET session_replication_role = replica;
INSERT INTO auth.users (id) VALUES ('e2960000-0000-0000-0000-0000000000a1'), ('e2960000-0000-0000-0000-0000000000b1') ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, role, display_name) VALUES
  ('e2960000-0000-0000-0000-0000000000a1', 'admin', 't296 admin'), ('e2960000-0000-0000-0000-0000000000b1', 'user', 't296 user')
  ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;
SET session_replication_role = DEFAULT;
DELETE FROM ai_model_candidates;

SELECT set_config('request.jwt.claim.role', 'service_role', false);
DO $$
DECLARE n int;
BEGIN
  -- First sighting → returned (that is the request); second sighting → not again.
  SELECT count(*) INTO n FROM record_ai_model_candidates('vision', 'gemini',
    '[{"model":"gemini-3.5-flash-lite","reason":"pricier","price":{"in":300000,"out":2500000,"source":"list"},"current_model":"gemini-3.1-flash-lite","current_price":{"in":250000,"out":1500000}},
      {"model":"gemini-3.9-flash-lite","reason":"unpriced","price":null,"current_model":"gemini-3.1-flash-lite"}]');
  ASSERT n = 2, format('two new requests, got %s', n);
  SELECT count(*) INTO n FROM record_ai_model_candidates('vision', 'gemini',
    '[{"model":"gemini-3.5-flash-lite","reason":"pricier","price":{"in":300000,"out":2500000}}]');
  ASSERT n = 0, 'not asked twice';
  -- An unpriced request whose price became known is asked again (now approvable).
  SELECT count(*) INTO n FROM record_ai_model_candidates('vision', 'gemini',
    '[{"model":"gemini-3.9-flash-lite","reason":"pricier","price":{"in":400000,"out":3000000}}]');
  ASSERT n = 1, 'priced-now request asked again';
  -- mig 297: a cheaper model from another family is a request too.
  SELECT count(*) INTO n FROM record_ai_model_candidates('vision', 'gemini',
    '[{"model":"gemma-9-4b-it","reason":"cheaper","price":{"in":10000,"out":20000},"current_model":"gemma-4-26b-a4b-it"}]');
  ASSERT n = 1, 'cheaper request recorded and asked';
END $$;

-- Plain user: no.
SELECT set_config('request.jwt.claim.role', 'authenticated', false);
SELECT set_config('request.jwt.claim.sub', 'e2960000-0000-0000-0000-0000000000b1', false);
DO $$
BEGIN
  ASSERT NOT is_admin_caller(), 'user is not admin';
  BEGIN PERFORM admin_decide_ai_model_candidate('vision', 'gemini', 'gemini-3.5-flash-lite', true); RAISE EXCEPTION 'user approved';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- Admin: approve one, reject one; the panel lists them.
SELECT set_config('request.jwt.claim.sub', 'e2960000-0000-0000-0000-0000000000a1', false);
DO $$
DECLARE r jsonb;
BEGIN
  ASSERT is_admin_caller(), 'admin is admin';
  ASSERT admin_decide_ai_model_candidate('vision', 'gemini', 'gemini-3.5-flash-lite', true) = 'approved', 'approved';
  ASSERT admin_decide_ai_model_candidate('vision', 'gemini', 'gemini-3.9-flash-lite', false) = 'rejected', 'rejected';
  BEGIN PERFORM admin_decide_ai_model_candidate('vision', 'gemini', 'gemini-3.5-flash-lite', true); RAISE EXCEPTION 'decided twice';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Already decided' THEN RAISE; END IF; END;
  r := admin_ai_autopilot();
  ASSERT jsonb_array_length(r->'candidates') = 3, format('panel candidates %s', r->'candidates');
END $$;

-- Watcher: sees the approval, applies, supersedes the rest; a rejected model is not asked again.
SELECT set_config('request.jwt.claim.role', 'service_role', false);
DO $$
DECLARE n int;
BEGIN
  ASSERT (SELECT count(*) FROM ai_approved_candidates('vision', 'gemini')) = 1, 'approved visible to watcher';
  INSERT INTO ai_model_candidates (purpose, provider, model, reason, price) VALUES ('vision', 'gemini', 'gemini-3.6-flash-lite', 'pricier', '{"in":1,"out":1}');
  PERFORM mark_ai_model_candidate('vision', 'gemini', 'gemini-3.5-flash-lite', 'applied', 'applied after approval');
  ASSERT (SELECT status FROM ai_model_candidates WHERE model = 'gemini-3.6-flash-lite') = 'superseded', 'open request superseded';
  ASSERT (SELECT status FROM ai_model_candidates WHERE model = 'gemini-3.9-flash-lite') = 'rejected', 'rejected stays rejected';
  SELECT count(*) INTO n FROM record_ai_model_candidates('vision', 'gemini', '[{"model":"gemini-3.9-flash-lite","reason":"pricier","price":{"in":1,"out":1}}]');
  ASSERT n = 0, 'rejected model not asked again';
END $$;
ROLLBACK;
