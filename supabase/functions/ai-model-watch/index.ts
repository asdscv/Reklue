// Watch every provider's model list, and say what is new.
//
// Three times a model has moved under this app and it found out the expensive way: two Gemini
// models answered 404 "no longer available" while still sitting ahead of a working one in the
// fallback chain, `gemini-2.5-flash-lite` was quietly cut to twenty requests a day while it was
// the PRIMARY, and `deepseek-chat` stayed in the provider table for months after the API stopped
// listing it. Each was discovered by a learner hitting an error.
//
// A provider's model list is one HTTP call and it is authoritative. This calls it, hands the
// result to `record_ai_models`, and returns the diff. The DIFF is the notification: what to do
// about it belongs to whoever reads it, which is a scheduled GitHub Action.
//
// Service-role only. It reads nothing about any learner and writes nothing they can see.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { PROVIDERS, providerFor, resolveModel, resolveModelChain, routeEnv, type ModelRoute, type Purpose } from '../_shared/ai-providers.ts'
import { buildImageCardsPrompt, type GeneratedTemplateField } from '../_shared/ai-prompts.ts'
import { modelJsonText } from '../_shared/model-json.ts'
import {
  VISION_FIXTURE_URL, openrouterId, planRoute, priceFromOpenrouter, smokePassed, smokeRequest, visionCardsPassed, type Price,
} from '../_shared/ai-model-autopilot.ts'

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info' }
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

/** Which providers to poll, and the key each one needs. Text and vision may differ. */
function watchTargets(): Array<{ provider: string; apiKey: string; baseUrl: string }> {
  const env = (k: string) => Deno.env.get(k) ?? ''
  const seen = new Map<string, { provider: string; apiKey: string; baseUrl: string }>()

  const add = (provider: string, apiKey: string) => {
    const def = PROVIDERS[provider.trim()]
    if (!def || !apiKey.trim() || seen.has(provider)) return
    seen.set(provider, { provider, apiKey: apiKey.trim(), baseUrl: def.baseUrl })
  }
  add(env('AI_GENERATION_PROVIDER') || 'gemini', env('AI_GENERATION_PROVIDER_KEY'))
  add(env('AI_VISION_PROVIDER') || env('AI_GENERATION_PROVIDER') || 'gemini',
      env('AI_VISION_PROVIDER_KEY') || env('AI_GENERATION_PROVIDER_KEY'))
  return [...seen.values()]
}

/**
 * A provider's model ids.
 *
 * Both providers speak the OpenAI `GET /models` shape. Gemini prefixes ids with `models/`, which
 * is not what anyone types into `AI_GENERATION_MODEL` — stripping it here keeps the table
 * comparable with the provider registry and with what a human would write.
 */
async function listModels(baseUrl: string, apiKey: string): Promise<string[]> {
  const res = await fetch(`${baseUrl}/models`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(20_000),
  })
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 160)}`)
  const body = await res.json() as { data?: Array<{ id?: unknown }> }
  return (body.data ?? [])
    .map((m) => (typeof m.id === 'string' ? m.id.replace(/^models\//, '') : ''))
    .filter(Boolean)
}


const ENV = (k: string) => Deno.env.get(k) ?? undefined

/**
 * OpenRouter's public catalogue: list prices for models our own table has not priced yet, and
 * every listed model's input modalities (image reading must stay on models that take images).
 */
async function openrouterCatalogue(provider: string, models: string[], priced: Record<string, Price>):
  Promise<{ prices: Record<string, Price>; modalities: Record<string, string[]> }> {
  const out = { prices: {} as Record<string, Price>, modalities: {} as Record<string, string[]> }
  try {
    const res = await fetch('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(20_000) })
    if (!res.ok) return out
    const body = await res.json() as { data?: Array<{ id?: string; pricing?: { prompt?: unknown; completion?: unknown }; architecture?: { input_modalities?: string[] } }> }
    const byId = new Map((body.data ?? []).map((m) => [m.id ?? '', m]))
    for (const m of models) {
      const id = openrouterId(provider, m)
      const entry = id ? byId.get(id) : undefined
      if (!entry) continue
      if (Array.isArray(entry.architecture?.input_modalities)) out.modalities[m] = entry.architecture!.input_modalities!
      if (!priced[m]) {
        const p = priceFromOpenrouter(entry.pricing)
        if (p) out.prices[m] = p
      }
    }
  } catch {
    // The catalogue is a convenience: without it nothing new is priced, and nothing breaks.
  }
  return out
}

/**
 * The live check: the same endpoint, key and response format a real call uses. Twice.
 * Returns null when it passed, otherwise WHY — an HTTP status with the start of the provider's
 * error, or what the model answered — so a failed check can be acted on instead of guessed at.
 * (The first approval, gemini-2.5-flash-lite on 2026-12-09, failed with no reason recorded.)
 */
/** The real card photo, fetched once per run; null when it cannot be (then the «47» check is used). */
let fixtureImage: Promise<string | null> | null = null
function visionFixture(): Promise<string | null> {
  fixtureImage ??= (async () => {
    try {
      const res = await fetch(VISION_FIXTURE_URL, { signal: AbortSignal.timeout(15_000) })
      if (!res.ok) return null
      const bytes = new Uint8Array(await res.arrayBuffer())
      let bin = ''
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return `data:image/png;base64,${btoa(bin)}`
    } catch {
      return null
    }
  })()
  return fixtureImage
}

/** Image models: the real card-from-photo prompt on the TOEIC page, within the production timeout. */
async function visionRealCheck(baseUrl: string, apiKey: string, model: string, timeoutMs: number, reasoningEffort?: string): Promise<string | null | 'no-fixture'> {
  const image = await visionFixture()
  if (!image) return 'no-fixture'
  const fields = [{ key: 'front', name: 'Word' }, { key: 'back', name: 'Meaning' }, { key: 'example', name: 'Example' }]
    .map((f, i) => ({ ...f, type: 'text' as const, order: i }))
  const { systemPrompt, userPrompt } = buildImageCardsPrompt(fields, 20, 'ko')
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: [{ type: 'text', text: userPrompt }, { type: 'image_url', image_url: { url: image } }] },
        ],
        response_format: { type: 'json_object' },
        max_tokens: 4000,
        temperature: 0.3,
        ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (!res.ok) return `real photo: HTTP ${res.status}: ${(await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200)}`
    const body = await res.json() as { choices?: Array<{ message?: { content?: string } }> }
    const content = body.choices?.[0]?.message?.content ?? ''
    return visionCardsPassed(content) ? null : `real photo: fewer than 8 of 10 words read — ${content.replace(/\s+/g, ' ').slice(0, 120) || '(empty)'}`
  } catch (e) {
    return `real photo: ${e instanceof Error ? e.message.slice(0, 120) : String(e)} (limit ${Math.round(timeoutMs / 1000)}s)`
  }
}

async function smoke(purpose: Purpose, baseUrl: string, apiKey: string, model: string, reasoningEffort?: string, timeoutMs = 30_000): Promise<string | null> {
  if (purpose === 'vision') {
    const real = await visionRealCheck(baseUrl, apiKey, model, timeoutMs, reasoningEffort)
    if (real !== 'no-fixture') return real
  }
  for (let i = 0; i < 2; i++) {
    try {
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(smokeRequest(purpose, model, reasoningEffort)),
        signal: AbortSignal.timeout(45_000),
      })
      if (!res.ok) return `HTTP ${res.status}: ${(await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 200)}`
      const body = await res.json() as { choices?: Array<{ message?: { content?: string } }> }
      const content = body.choices?.[0]?.message?.content ?? ''
      if (!smokePassed(purpose, content)) return `unexpected answer: ${content.replace(/\s+/g, ' ').slice(0, 120) || '(empty)'}`
    } catch (e) {
      return `request failed: ${e instanceof Error ? e.message.slice(0, 120) : String(e)}`
    }
  }
  return null
}

interface AutopilotReport {
  switched: Array<{ purpose: Purpose; provider: string; from: string; to: string; reason: string }>
  decisions: Array<{ purpose: Purpose; provider: string; model: string; reason: string; price?: Price }>
  problems: Array<{ purpose: Purpose; provider: string; error: string }>
  /** Newer models the autopilot would not take on its own, asked for the first time today (mig 296). */
  requests: Array<{ purpose: Purpose; provider: string; model: string; reason: string; price?: Price; current: string; currentPrice?: Price }>
  acknowledged: number
}

/** Decide and apply each purpose's route from the lists just fetched (mig 295). */
// deno-lint-ignore no-explicit-any
async function runAutopilot(supabase: any, found: Record<string, string[]>): Promise<AutopilotReport> {
  const report: AutopilotReport = { switched: [], decisions: [], problems: [], requests: [], acknowledged: 0 }
  const irrelevant = new Map<string, Set<string>>()
  const relevant = new Map<string, Set<string>>()

  for (const purpose of ['text', 'vision'] as Purpose[]) {
    const base = resolveModel(purpose, ENV)
    if (!base) continue
    const provider = providerFor(purpose, ENV)
    const live = found[provider]
    if (!live) { report.problems.push({ purpose, provider, error: 'model list unavailable' }); continue }

    const { data: state, error: stateError } = await supabase.rpc('ai_autopilot_state', { p_provider: provider })
    if (stateError) { report.problems.push({ purpose, provider, error: stateError.message }); continue }
    const prices = (state?.prices ?? {}) as Record<string, Price>
    const settings = state?.settings ?? { enabled: true, max_price_increase_pct: 30 }
    const route = ((state?.routes ?? []) as Array<{ purpose: string; provider: string; model: string; fallbacks: string[]; pinned: boolean }>)
      .find((r) => r.purpose === purpose && r.provider === provider)

    // First run: what the deployment runs today becomes the route, so nothing changes by itself.
    const current = route ?? {
      model: base.model,
      fallbacks: resolveModelChain(purpose, ENV).slice(1).map((m) => m.model),
      pinned: false,
    }
    if (!route) {
      const { error } = await supabase.rpc('apply_ai_model_route', {
        p_purpose: purpose, p_provider: provider, p_model: current.model, p_fallbacks: current.fallbacks,
        p_reason: 'baseline: the deployment settings at the first autopilot run',
      })
      if (error) { report.problems.push({ purpose, provider, error: error.message }); continue }
    }

    const def = PROVIDERS[provider]
    const { prices: listPrices, modalities } = await openrouterCatalogue(provider, live, prices)
    // The daily health check: the model in use gets the same live check a candidate does. Missing
    // from the list is not the same as gone (providers rename and keep the old name answering), and
    // listed is not the same as usable (Google lists gemini-2.5-flash-lite but refuses it to new
    // users) — so the model itself is asked, every day.
    const health = await smoke(purpose, base.baseUrl, base.apiKey, current.model, def?.reasoningEffort, base.timeoutMs)
    if (health && live.includes(current.model)) {
      report.problems.push({ purpose, provider, error: `the current model ${current.model} failed today's live check — ${health}` })
    }
    const currentAnswers = live.includes(current.model) ? undefined : health === null
    const plan = planRoute({
      current, live, prices, listPrices, maxIncreasePct: settings.max_price_increase_pct, currentAnswers, purpose, modalities,
    })
    for (const m of plan.irrelevant) {
      if (!irrelevant.has(provider)) irrelevant.set(provider, new Set())
      irrelevant.get(provider)!.add(m)
    }
    if (!relevant.has(provider)) relevant.set(provider, new Set())
    for (const m of [current.model, ...current.fallbacks, ...plan.eligible.map((e) => e.model), ...plan.pending.map((p) => p.model)]) {
      relevant.get(provider)!.add(m)
    }
    for (const p of plan.pending) {
      report.decisions.push({ purpose, provider, model: p.model, reason: p.reason, price: p.price })
    }

    // Requests: newer models it will not take by itself. Recorded every day, asked once (mig 296).
    const askable = [...plan.pending.filter((p) => p.reason === 'pricier' || p.reason === 'unpriced'), ...plan.cheaper]
    if (askable.length) {
      const { data: fresh, error } = await supabase.rpc('record_ai_model_candidates', {
        p_purpose: purpose, p_provider: provider,
        p_items: askable.map((p) => ({
          model: p.model, reason: p.reason,
          price: p.price ? { ...p.price, source: prices[p.model] ? 'table' : 'list' } : null,
          current_model: current.model, current_price: prices[current.model] ?? null,
        })),
      })
      if (error) report.problems.push({ purpose, provider, error: error.message })
      for (const r of (fresh ?? []) as Array<{ model: string; reason: string; price: (Price & { source?: string }) | null }>) {
        report.requests.push({ purpose, provider, model: r.model, reason: r.reason, price: r.price ?? undefined,
          current: current.model, currentPrice: prices[current.model] })
      }
    }

    let applied = false
    // Approved by an admin: price limit waived, live check and pricing rule still apply.
    const { data: approvedRows } = await supabase.rpc('ai_approved_candidates', { p_purpose: purpose, p_provider: provider })
    for (const a of (approvedRows ?? []) as Array<{ model: string; price: (Price & { source?: string }) | null }>) {
      if (applied) break
      const mark = (status: string, note: string) => supabase.rpc('mark_ai_model_candidate',
        { p_purpose: purpose, p_provider: provider, p_model: a.model, p_status: status, p_note: note })
      if (a.model === current.model) { await mark('applied', 'already the current model'); continue }
      if (!live.includes(a.model)) { await mark('failed', `${provider} no longer lists it`); continue }
      const why = await smoke(purpose, base.baseUrl, base.apiKey, a.model, def?.reasoningEffort, base.timeoutMs)
      if (why) {
        await mark('failed', `failed the live check — ${why}`)
        report.problems.push({ purpose, provider, error: `approved ${a.model} failed the live check — ${why}` })
        continue
      }
      const reason = `approved: ${a.model} approved by an admin, live check passed`
      const { data, error } = await supabase.rpc('apply_ai_model_route', {
        p_purpose: purpose, p_provider: provider, p_model: a.model, p_fallbacks: plan.fallbacks(a.model),
        p_reason: reason, p_actor: 'admin',
        p_price: !prices[a.model] && a.price
          ? { in: a.price.in, out: a.price.out, note: `auto: OpenRouter list price, approved ${new Date().toISOString().slice(0, 10)}` }
          : null,
      })
      if (error) { await mark('failed', error.message); report.problems.push({ purpose, provider, error: error.message }); continue }
      if (data?.applied) {
        await mark('applied', 'applied after approval')
        report.switched.push({ purpose, provider, from: current.model, to: a.model, reason })
        applied = true
      } else {
        await mark('failed', String(data?.reason ?? 'not applied'))
      }
    }

    const mayAct = (settings.enabled || plan.action === 'retired') && !applied
    if (mayAct && (plan.action === 'upgrade' || plan.action === 'retired')) {
      for (const e of plan.eligible) {
        const why = await smoke(purpose, base.baseUrl, base.apiKey, e.model, def?.reasoningEffort, base.timeoutMs)
        if (why) {
          report.decisions.push({ purpose, provider, model: e.model, reason: `failed live check — ${why}` })
          continue
        }
        const priceWord = e.priceSource === 'list' ? 'from the public list' : e.priceSource === 'carried' ? `carried from ${current.model} (renamed tier)` : 'on file'
        const reason = plan.action === 'retired'
          ? `retired: ${current.model} is no longer listed by ${provider} and failed the live check; ${e.model} passed, price ${priceWord}`
          : `upgrade: newer ${provider} model in the same family, price ${priceWord}, live check passed`
        const { data, error } = await supabase.rpc('apply_ai_model_route', {
          p_purpose: purpose, p_provider: provider, p_model: e.model, p_fallbacks: plan.fallbacks(e.model),
          p_reason: reason,
          p_price: e.priceSource === 'list'
            ? { in: e.price.in, out: e.price.out, note: `auto: OpenRouter list price ${new Date().toISOString().slice(0, 10)}` }
            : e.priceSource === 'carried'
              ? { in: e.price.in, out: e.price.out, note: `auto: carried from ${current.model} — renamed tier, verify against the invoice` }
              : null,
        })
        if (error) { report.problems.push({ purpose, provider, error: error.message }); continue }
        if (data?.applied) {
          report.switched.push({ purpose, provider, from: current.model, to: e.model, reason })
          applied = true
        }
        break
      }
    }
    if (plan.action === 'retired_stuck' || (plan.action === 'retired' && !applied)) {
      report.problems.push({ purpose, provider, error: `${current.model} is no longer listed and no priced replacement passed the live check` })
    }
    if (!applied) {
      // Keep the model, but drop fallbacks the provider no longer lists. Never add any here: the
      // chain is the deployment's (or a human's) choice until a switch rebuilds it.
      const tidy = plan.tidy
      if (tidy.join(',') !== current.fallbacks.join(',')) {
        const { error } = await supabase.rpc('apply_ai_model_route', {
          p_purpose: purpose, p_provider: provider, p_model: current.model, p_fallbacks: tidy,
          p_reason: 'tidy: fallbacks the provider no longer lists were dropped',
        })
        if (error) report.problems.push({ purpose, provider, error: error.message })
      }
    }
  }

  // Models no route will ever use (TTS, live, image generation, other tiers): acknowledged, so the
  // daily report carries only what a person could act on.
  for (const [provider, models] of irrelevant) {
    const keep = relevant.get(provider) ?? new Set()
    const ack = [...models].filter((m) => !keep.has(m))
    if (!ack.length) continue
    const { data } = await supabase.rpc('auto_acknowledge_ai_models', { p_provider: provider, p_models: ack })
    report.acknowledged += Number(data ?? 0)
  }
  return report
}


/**
 * «사진 시험»: one image through the REAL card-from-photo prompt on the vision chain the app uses
 * today (route-aware), primary and first fallback side by side. Nothing is stored, nobody is
 * charged. For checking a model's reading before trusting it with learners (대표 2026-12-10
 * «너가 테스트를 한 번 해보는 건 어때?» after image reading moved to gemma-4-26b).
 */
// deno-lint-ignore no-explicit-any
async function runProbe(supabase: any, probe: { image?: unknown; fields?: unknown; cardCount?: unknown; uiLang?: unknown }): Promise<Response> {
  const image = typeof probe.image === 'string' ? probe.image : ''
  if (!/^data:image\/(png|jpeg|webp);base64,/.test(image) || image.length > 4_000_000) {
    return json({ error: 'probe.image must be a PNG/JPEG/WebP data URL under 4 MB' }, 400)
  }
  const { data: routes } = await supabase.rpc('get_ai_model_routes')
  const env = routeEnv(ENV, Array.isArray(routes) ? routes as ModelRoute[] : [])
  const chain = resolveModelChain('vision', env).slice(0, 2)
  if (!chain.length) return json({ error: 'vision is not configured' }, 503)
  const fields = (Array.isArray(probe.fields) ? probe.fields : [
    { key: 'front', name: 'Word' }, { key: 'back', name: 'Meaning' }, { key: 'example', name: 'Example' },
  ]).map((f: { key: string; name: string }, i: number) => ({ key: f.key, name: f.name, type: 'text', order: i })) as GeneratedTemplateField[]
  const cardCount = Math.min(30, Math.max(1, Number(probe.cardCount) || 20))
  const { systemPrompt, userPrompt } = buildImageCardsPrompt(fields, cardCount, typeof probe.uiLang === 'string' ? probe.uiLang : 'ko')

  const results = []
  for (const m of chain) {
    const started = Date.now()
    try {
      const res = await fetch(`${m.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${m.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: m.model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: [{ type: 'text', text: userPrompt }, { type: 'image_url', image_url: { url: image } }] },
          ],
          response_format: { type: 'json_object' },
          max_tokens: 4000,
          temperature: 0.3,
          ...(m.reasoningEffort ? { reasoning_effort: m.reasoningEffort } : {}),
        }),
        signal: AbortSignal.timeout(m.timeoutMs),
      })
      const ms = Date.now() - started
      if (!res.ok) {
        results.push({ model: m.model, ok: false, ms, error: `HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 300)}` })
        continue
      }
      const body = await res.json() as { choices?: Array<{ message?: { content?: string } }>; usage?: unknown }
      const content = body.choices?.[0]?.message?.content ?? ''
      try {
        const parsed = JSON.parse(modelJsonText(content)) as { cards?: Array<{ field_values?: Record<string, string> }> }
        const cards = (parsed.cards ?? []).map((c) => c.field_values ?? {})
        results.push({ model: m.model, ok: cards.length > 0, ms, usage: body.usage ?? null, cards })
      } catch {
        results.push({ model: m.model, ok: false, ms, usage: body.usage ?? null, error: 'not JSON', raw: content.slice(0, 400) })
      }
    } catch (e) {
      results.push({ model: m.model, ok: false, ms: Date.now() - started, error: e instanceof Error ? e.message : String(e) })
    }
  }
  return json({ probe: results })
}

/** Constant-time string compare. Equal lengths are checked by the caller. */
function timingSafeEqual(a: string, b: string): boolean {
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  // The DATABASE decides who may do this, not a string comparison here.
  //
  // Comparing the header against `SUPABASE_SERVICE_ROLE_KEY` rejected a perfectly valid caller:
  // a project has more than one service credential — the legacy JWT and the newer `sb_secret_…`
  // form — and only one of them is in that variable. So the caller's own token builds the client
  // and `record_ai_models` applies its `auth.role() = 'service_role'` check, which is the same
  // rule stated once, in the place that owns the table.
  //
  // A SECOND door, for the scheduler: `x-watch-token`.
  //
  // The daily run lives in GitHub Actions, and the only credential that could open the first door
  // is a service-role key — the highest-privilege secret the project has, for a job whose entire
  // power is "ask two vendors what models they sell". A leaked key there is a database; a leaked
  // token here is a wasted HTTP request. So the scheduler gets a purpose-built secret and the
  // function supplies the service role itself, from an environment variable that never leaves
  // Supabase.
  //
  // Constant-time compare, because this is a shared secret checked against a header and the
  // difference between a fast reject and a slow one is a character-by-character oracle.
  const watchToken = (Deno.env.get('MODEL_WATCH_TOKEN') ?? '').trim()
  const offered = (req.headers.get('x-watch-token') ?? '').trim()
  const viaToken = watchToken.length >= 16 && offered.length === watchToken.length
    && timingSafeEqual(offered, watchToken)

  const auth = req.headers.get('Authorization') ?? ''
  if (!viaToken && !auth.startsWith('Bearer ')) {
    return json({ error: 'Service role or watch token required' }, 403)
  }

  // A THIRD door, for the admin panel's «apply now»: a signed-in admin's own JWT. The database says
  // whether the caller is an admin (same rule as every admin RPC); only then does the function use
  // the service role it already holds. Anyone else falls through to the old path and is refused by
  // `record_ai_models`.
  let elevated = viaToken
  if (!viaToken) {
    const asCaller = createClient(Deno.env.get('SUPABASE_URL') ?? '', Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
      global: { headers: { Authorization: auth } }, auth: { persistSession: false },
    })
    const { data: isAdmin } = await asCaller.rpc('is_admin_caller')
    elevated = isAdmin === true
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    elevated
      ? (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')
      : auth.slice('Bearer '.length),
    { auth: { persistSession: false } },
  )

  const reqBody = await req.json().catch(() => ({})) as { probe?: Record<string, unknown> }
  if (reqBody?.probe) {
    if (!elevated) return json({ error: 'Watch token or admin required' }, 403)
    return runProbe(supabase, reqBody.probe)
  }

  const found: Record<string, string[]> = {}
  const added: Array<{ provider: string; model: string }> = []
  const failures: Array<{ provider: string; error: string }> = []

  for (const target of watchTargets()) {
    try {
      const models = await listModels(target.baseUrl, target.apiKey)
      // An empty list is a failed fetch dressed as a success; `record_ai_models` refuses it, and
      // this refuses to even ask, so one provider's outage cannot retire its whole catalogue.
      if (!models.length) throw new Error('empty model list')
      found[target.provider] = models

      const { data, error } = await supabase.rpc('record_ai_models', {
        p_provider: target.provider, p_models: models,
      })
      if (error) throw new Error(error.message)
      for (const row of (data ?? []) as Array<{ new_model: string }>) {
        added.push({ provider: target.provider, model: row.new_model })
      }
    } catch (e) {
      // One provider failing must not stop the others being checked — a Gemini outage should
      // not blind us to a DeepSeek release.
      failures.push({ provider: target.provider, error: e instanceof Error ? e.message : String(e) })
    }
  }

  // A non-service caller recorded nothing above; the autopilot would only fail the same way.
  const autopilot = Object.keys(found).length ? await runAutopilot(supabase, found)
    : { switched: [], decisions: [], problems: [], requests: [], acknowledged: 0 }

  const { data: pending, error: pendingError } = await supabase.rpc('unacknowledged_ai_models')
  // A caller without the service role gets here having recorded nothing, and this is where it
  // shows: say so plainly rather than returning an empty, successful-looking report.
  if (pendingError) return json({ error: pendingError.message }, 403)

  return json({
    checked: Object.fromEntries(Object.entries(found).map(([p, m]) => [p, m.length])),
    added,
    // Everything nobody has looked at yet, not just today's additions: a run that adds nothing
    // should still report a model that appeared last week and was never triaged.
    unacknowledged: pending ?? [],
    autopilot,
    failures,
  }, failures.length && !Object.keys(found).length ? 502 : 200)
})
