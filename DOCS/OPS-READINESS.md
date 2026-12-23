# Ops Readiness — what shipped & what's deferred

Autonomous ops-hardening pass (2026-07-27), from the 71-lever audit. Everything below
marked **LIVE** is applied to prod + deployed. **DEFERRED** items were intentionally NOT
shipped while the owner was away — they change live behavior, need a product decision, or
are pure cleanup with no urgency. Each has a "how" for when you want it.

---

## ✅ Shipped this pass (LIVE on prod)

### Pack A — Safety & kill switches (migs 153, edge fns)
- **system_flags** runtime switches: `maintenance_mode`, `ai_generation_enabled`,
  `payments_enabled`. Toggle from **Admin → System → System controls**, or ask Claude.
  Defaults = all on (no behavior change until toggled).
- **Kill switches enforced** in edge fns: ai-generate (AI + burst rate 20/min), tts (rate
  120/min), lemonsqueezy-checkout (payments). All fail-open on a flags-read blip.
- **User ban now has teeth**: `user_status` = banned/suspended → blocked from AI, TTS,
  checkout, and `register_session` (can't hold a session). Was previously cosmetic.
- **Marketplace takedown**: `admin_set_listing_active(listing_id, active)` RPC.

### Pack B — Config-ize growth levers (mig 154) — backend
- **AI free daily quota** (`free_cards_per_day`, was hardcoded 10) → `admin_set_ai_free_quota(n)`.
  Clients already read `get_ai_generation_quota().free_limit`, so they follow.
- **Owned-card cap**: `admin_set_card_limit(max_owned_cards, count_official)` (config table
  had no setter — was raw SQL).
- **AI margin/pricing**: `set_ai_pricing_settings(...)` opened to admin (was service-role only).
- Earlier this session: **`admin_set_billing_product`** (mig 152) — change any plan/pack
  price/title/card-limit without a deploy; credit packs keep grant == price (1:1) automatically.

### Pack C — Legal pages (packages/web/public/*.html)
- Removed dropped **TossPayments** from privacy + refund policies (USD-only via Lemon Squeezy
  MoR + Apple/Google IAP). Terms: session policy = 1/platform, subscriptions now describe
  Standard/Pro + AI credit packs + USD + providers. "Last updated" → 2026-07-27.
- Still static HTML. If you want no-deploy legal edits, move the bodies into a DB row +
  a public read RPC (small follow-up).

### Pack D — GDPR
- **Analytics opt-out**: Settings → Privacy & data. Off = the 3 tracking hooks short-circuit
  before their RPC (nothing leaves the browser). Stored as a local pref.
- **Web account deletion**: Settings → Privacy & data (parity with mobile; same
  `delete_user_account` RPC, two-step confirm).

**Refunds** were already one-click in Admin → Billing (real provider refund + our-side
reversal). No change needed.

---

## ⏸ Deferred (decide when you're back)

| Item | Why deferred | How to do it |
|---|---|---|
| ~~**Pack B admin UI** (quota/card/margin input fields)~~ | ✅ **DONE (mig 177 + Admin → System)** — the blocker was not the form, it was that there was no **read** path: both config tables are RLS-enabled with zero policies and no getter RPC existed, so a form could not show the current value, and a blind form on money knobs invites overwriting a number you cannot see. mig 177 adds `admin_get_growth_levers()` (admin/service_role gated); the panel reads first, saves each field independently, and mirrors the RPC bounds — including refusing `target_margin_bps = 10000`, which is a divisor in the charging formula and would silently charge nothing. `usd_won_rate` is deliberately not exposed (mig 149 pins it to 1). |
| ~~**Web ConfigStep reads server free_limit**~~ | ✅ **DONE (PR #374)** — the `10` was a hand-copied mirror of the quota, so raising it above 10 silently capped the wizard's default on web *and* mobile. The clamp was never needed: `get_ai_generation_quota` returns `remaining = GREATEST(0, free_limit − used)`, so the value both clients already held was already bounded. Replaced by the one bound the client legitimately owns — its own input range — in `shared/lib/ai/card-count.ts`, shared so the platforms cannot drift again. |
| **Per-plan entitlement** (paid tiers get a bigger free AI quota) | Monetization decision — today paying only raises the card cap, not AI. | `plan_entitlements` (or `billing_products.features` JSONB) read by `_ai_free_cards_per_day()`; needs your pricing intent. |
| **Discount / coupon / free-trial** | Product decision. | Short term: use store-native discounts (Lemon Squeezy codes, App Store/Play promo). |
| **Server-side audit trail** (fold `logAction` into each admin RPC + capture IP) | Touches many money/admin RPCs — not safe to refactor unattended. | Move the audit INSERT server-side inside each `admin_*` RPC. |
| **Quota reset timezone** (UTC → Asia/Seoul) | Changes reset accounting — risky to flip unattended. | Key usage rows by a configurable offset. |
| **Disposable-email denylist at signup** | A bad list blocks real signups. | BEFORE INSERT trigger / Auth hook reading a small config table. |
| **Credit expiry** (breakage / deferred-revenue) | Policy + must disclose in ToS first. | Optional `valid_until` + scheduled sweep, off by default. |
| **Push / broadcast announcements** | Larger feature (persist expo tokens + broadcast fn + consent). | Own project. |
| ~~**Dead code**: `admin_set_session_override` / `max_sessions_override`~~ | ✅ **DONE (mig 176)** — dropped. It was not inert but *misleading*: the function still passed its `is_admin()` gate and still answered `{"success": true}` while changing nothing, because mig 093's one-session-per-platform rewrite never read the key (confirmed against `pg_proc`: the only mention left was its own writer). It also wrote to the legacy `subscriptions` table, so even a re-wire would have read the wrong place. The dead JSONB key is stripped too — printed to the apply log first — so a future per-tier device-count feature cannot silently inherit overrides set months earlier. `session_override_removed_test.sql` re-proves the live limiter after the removal. |
| **Account deletion grace window** (soft-delete before purge) | Changes destructive semantics — needs care. | Make `delete_user_account` soft-delete + a scheduled purge. |

---

## Prod migration state (2026-07-31)
Prod is synced to **mig 171**. This release applied `160 → 161(expand) → 162 → 165 → 167 → 168 → 169 → 170`
**before** promoting `develop`→`main`, then `171` (contract) **after** the cutover build was serving —
because 161-as-written bundled expand+contract and would have dropped `insert_study_log` / revoked the
direct study writes out from under the still-live pre-cutover build (hence the 161/171 split, PR #351).
Verified on prod: cutover RPCs reachable by `authenticated`, `insert_study_log` → PGRST202, direct
`study_logs`/`user_card_progress` writes → 42501, `cards` content columns still writable.

## Prod migration 291 (2026-11-21)

운영 이력 290과 기존 평점 검증식을 먼저 확인했다. 드라이런을 롤백한 뒤 마이그레이션 291과 이력 기록을 한 트랜잭션으로 적용했다. 순차·랜덤·날짜별 학습에서 `known`, `unknown`, `next`가 각각 기록되고 완료 집계에 포함되는 것을 운영 DB에서 확인했다. 검증 트랜잭션은 롤백했다. 내부 RPC의 실행 권한 제한과 SRS 리비전 검증도 유지됐다. [학습 세션 감사 PR #672](https://github.com/asdscv/Reklue/pull/672)

## Note on git drift
Prod DB has migs 148–154 applied; the migration **files** live on the `feat/mobile-iap-integration`
branch (committed) and reconcile to `main` when that branch merges. Web ops changes (Pack A UI,
C, D) went to `main` via clean PRs (#314, #315) and are deployed. No functional impact.

## 자동 수리 (`scripts/repair_agent.py`)

운영 감시 이상, develop CI 실패, 사람이 넣은 과제 파일을 작업 하나로 접수해 Claude Code 로 고친다. 이 저장소 전용이고 유지 관리자의 컴퓨터에서만 돈다. **기본은 꺼짐.** 이슈·PR·댓글은 신호나 지시로 쓰지 않으며, 공개 저장소이므로 self-hosted runner 를 등록하지 않는다.

흐름: 신호 → 수정(새 워크트리) → 별도 읽기 전용 검토 → `scripts/local_ci.py` → 푸시·PR → 그 커밋의 GitHub CI 통과 → develop 머지 → «운영 릴리스 준비됨» 기록. 모델은 파일만 고치고 git·검사·머지는 실행기가 한다.

| 모드 | 하는 일 |
|---|---|
| `off` | 없음(기본) |
| `diagnose` | 진단만 |
| `draft` | 검토·로컬 검사를 통과한 로컬 커밋까지 |
| `develop` | develop 머지까지. main 릴리스는 하지 않는다 |

> ★ **지금은 `develop` 모드도 푸시 직전에 멈춘다.** Cloudflare Git 연동이 develop 뿐 아니라 **기능 브랜치 푸시도 웹 운영에 100% 배포한다**(실측 2026-12-17: #722 의 브랜치 커밋이 머지 전에 운영 버전이 됐다). Cloudflare Workers Builds 에서 운영 브랜치를 `main` 으로 바꾸고 다른 브랜치는 배포하지 않게 한 것을 확인한 뒤에만 `set web_deploys_on '[]'` 로 푼다. develop 은 계속 배포되게 둘 거면 `'["develop"]'` 이고, 그때는 PR 까지만 간다.

```bash
python3 scripts/repair_agent.py on [모드]         # 켜기(기본 diagnose). 자동 실행 등록까지
python3 scripts/repair_agent.py off               # 끄기. 재부팅해도 꺼져 있다
python3 scripts/repair_agent.py status            # 모드·관문·작업·신호 문제
python3 scripts/repair_agent.py summary           # 끝남·멈춤·결정 필요
python3 scripts/repair_agent.py set mode draft
python3 scripts/repair_agent.py set watchdog_kv <감시 상태 KV 네임스페이스 ID>
python3 scripts/repair_agent.py set claude_config_dir <로그인된 Claude 설정 폴더>
python3 scripts/repair_agent.py tick              # 한 번 돌기
python3 scripts/repair_agent.py show|retry|close <작업 ID>
python3 scripts/repair_agent.py stop|start        # STOP 파일
python3 scripts/repair_agent.py plist             # launchd(맥)·systemd(WSL) 설정 출력만. 설치는 사람이
scripts/local_ci.py                               # CI 의 lint·타입·단위·워커·i18n·구조 검사만 로컬에서
uv run --with pyyaml==6.0.3 python scripts/test_repair_agent.py
```

- 과제는 `~/.local/share/reklue-repair/inbox/` 에 `.md`·`.txt` 로 넣는다. 장부·로그·요약도 그 폴더에 있다(저장소 밖).
- AI 는 열린 대화형 Claude Code 가 있고 1분 부하가 CPU 수의 2배 이하일 때만, 구독 로그인으로, 하루 10회까지 부른다. 사건마다 수정은 2번까지다.
- 결제·크레딧·가격·권한·인증·RLS·`supabase/`·비밀값·워크플로·의존성·빌드와 네이티브 설정·`scripts/` 는 고치지 않고 진단만 남긴다. 보안 사건은 PR 을 만들지 않는다.
- PR·커밋 글은 모델이 쓰지 않는다. 바뀐 경로로 만든 정해진 문장이고, 변경 내용까지 내부 정보 검사를 거친다.
- DB 검사(Supabase·Postgres)는 로컬에서 돌지 않고 PR 의 GitHub CI 가 맡는다.
