-- ============================================================================
-- ai_model_autopilot_test.sql — mig 295: routes move by themselves, but never to an unpriced
-- model, never over a pin (unless the pinned model is retired), and every move is logged.
-- Also: a new Jev version carries the last Jev rate instead of falling to the pessimistic one.
-- Runs in a txn and ROLLBACKs.
-- ============================================================================
\set ON_ERROR_STOP on
BEGIN;
SET session_replication_role = replica;
INSERT INTO auth.users (id) VALUES ('e2950000-0000-0000-0000-0000000000a1'), ('e2950000-0000-0000-0000-0000000000b1') ON CONFLICT DO NOTHING;
INSERT INTO profiles (id, role, display_name) VALUES
  ('e2950000-0000-0000-0000-0000000000a1', 'admin', 't295 admin'),
  ('e2950000-0000-0000-0000-0000000000b1', 'user', 't295 user')
  ON CONFLICT (id) DO UPDATE SET role = EXCLUDED.role;
SET session_replication_role = DEFAULT;
DELETE FROM ai_model_routes; DELETE FROM ai_model_route_log;

-- ═══ service role ══════════════════════════════════════════════════════════
SELECT set_config('request.jwt.claim.role', 'service_role', false);
DO $$
DECLARE r jsonb; n int;
BEGIN
  -- Unpriced → refused, whoever asks.
  BEGIN
    PERFORM apply_ai_model_route('text', 'gemini', 'gemini-9.9-flash-lite', '{}', 'upgrade: test');
    RAISE EXCEPTION 'unpriced model was routed';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'Unpriced model:%' THEN RAISE; END IF;
  END;

  -- Baseline on a priced model; an unpriced fallback is dropped, a priced one kept, primary never repeated.
  r := apply_ai_model_route('text', 'gemini', 'gemini-3.1-flash-lite',
         ARRAY['gemini-3.1-flash-lite', 'gemini-nope', 'gemini-2.5-flash'], 'baseline: test');
  ASSERT (r->>'applied')::boolean, 'baseline applied';
  ASSERT (SELECT fallbacks FROM ai_model_routes WHERE purpose = 'text') = ARRAY['gemini-2.5-flash'], 'fallbacks cleaned';

  -- A list price is written once with its note, then the route moves; the move is logged.
  r := apply_ai_model_route('text', 'gemini', 'gemini-3.8-flash-lite', ARRAY['gemini-3.1-flash-lite'], 'upgrade: test',
         'auto', '{"in": 300000, "out": 1600000, "note": "auto: OpenRouter list price test"}');
  ASSERT (r->>'applied')::boolean, 'upgrade applied';
  ASSERT EXISTS (SELECT 1 FROM ai_pricing_config WHERE model = 'gemini-3.8-flash-lite' AND note LIKE 'auto:%'), 'price row written';
  ASSERT (SELECT previous_model FROM ai_model_routes WHERE purpose = 'text') = 'gemini-3.1-flash-lite', 'previous kept';
  SELECT count(*) INTO n FROM ai_model_route_log WHERE purpose = 'text';
  ASSERT n = 2, format('two log rows, got %s', n);

  -- The edge function reads it.
  ASSERT (SELECT model FROM get_ai_model_routes() WHERE purpose = 'text') = 'gemini-3.8-flash-lite', 'route readable by service role';

  -- Pinned: automation may not move it…
  UPDATE ai_model_routes SET pinned = true WHERE purpose = 'text';
  r := apply_ai_model_route('text', 'gemini', 'gemini-3.1-flash-lite', '{}', 'upgrade: test');
  ASSERT NOT (r->>'applied')::boolean AND r->>'reason' = 'pinned', 'pinned route held';
  -- …unless the pinned model is retired; then it moves and the pin is released.
  r := apply_ai_model_route('text', 'gemini', 'gemini-3.1-flash-lite', '{}', 'retired: test');
  ASSERT (r->>'applied')::boolean, 'retired moves a pinned route';
  ASSERT NOT (SELECT pinned FROM ai_model_routes WHERE purpose = 'text'), 'pin released on retirement';

  -- Jev: a new version carries the last Jev rate; any other unknown model still resolves to nothing.
  ASSERT (SELECT in_rate FROM _ai_resolve_rate('typesafe', 'jev-9.0.0')) = (SELECT in_rate FROM _ai_resolve_rate('typesafe', 'jev-1.13.0')),
    'new jev version carries the last jev rate';
  ASSERT NOT EXISTS (SELECT 1 FROM _ai_resolve_rate('gemini', 'gemini-unknown')), 'other providers still unpriced';

  -- Irrelevant models get acknowledged.
  INSERT INTO ai_known_models (provider, model) VALUES ('gemini', 't295-gemini-4-live') ON CONFLICT DO NOTHING;
  ASSERT auto_acknowledge_ai_models('gemini', ARRAY['t295-gemini-4-live']) = 1, 'acknowledged one';

  -- State for the watcher.
  r := ai_autopilot_state('gemini');
  ASSERT (r->'settings'->>'enabled')::boolean AND (r->'settings'->>'max_price_increase_pct')::int = 30, 'default settings';
  ASSERT r->'prices' ? 'gemini-3.8-flash-lite', 'state carries prices';
END $$;

-- ═══ plain user: nothing ═══════════════════════════════════════════════════
SELECT set_config('request.jwt.claim.role', 'authenticated', false);
SELECT set_config('request.jwt.claim.sub', 'e2950000-0000-0000-0000-0000000000b1', false);
DO $$
BEGIN
  ASSERT NOT EXISTS (SELECT 1 FROM get_ai_model_routes()), 'routes hidden from users';
  BEGIN PERFORM apply_ai_model_route('text', 'gemini', 'gemini-2.5-flash', '{}', 'x'); RAISE EXCEPTION 'user routed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM admin_ai_autopilot(); RAISE EXCEPTION 'user read autopilot';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- ═══ admin: read, pin, unpin, settings ═════════════════════════════════════
SELECT set_config('request.jwt.claim.sub', 'e2950000-0000-0000-0000-0000000000a1', false);
DO $$
DECLARE r jsonb;
BEGIN
  r := apply_ai_model_route('text', 'gemini', 'gemini-2.5-flash', '{}', 'pinned by admin: test', 'admin', NULL, true);
  ASSERT (SELECT pinned FROM ai_model_routes WHERE purpose = 'text'), 'admin pin';
  PERFORM admin_unpin_ai_model_route('text');
  ASSERT NOT (SELECT pinned FROM ai_model_routes WHERE purpose = 'text'), 'admin unpin';
  r := admin_set_ai_autopilot(false, 10);
  ASSERT NOT (r->>'enabled')::boolean AND (r->>'max_price_increase_pct')::int = 10, 'settings saved';
  r := admin_ai_autopilot();
  ASSERT jsonb_array_length(r->'routes') = 1 AND jsonb_array_length(r->'log') >= 4, format('admin view %s', r);
  ASSERT (r->'routes'->0->'price'->>'in')::bigint > 0, 'route shows its price';
END $$;
ROLLBACK;
