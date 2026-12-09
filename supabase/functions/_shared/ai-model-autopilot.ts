// AI model autopilot — which model each purpose should run on, decided from the provider's own
// list instead of a human editing PROVIDERS / edge secrets (mig 295).
//
// The rules, in order:
//   1. Stay in the FAMILY the deployment chose: `gemini-3.1-flash-lite` → `gemini-*-flash-lite`,
//      `deepseek-v4-flash` → `deepseek-*-flash`. A family is a price tier and a capability tier;
//      jumping from flash-lite to pro is a business decision, not a model update.
//   2. Only general chat models: TTS, live/realtime, image/video/music generation, embeddings,
//      previews, experiments and dated snapshots are never candidates.
//   3. A newer version is taken only when its price is known (an unpriced model charges learners
//      the fallback rate, mig 214) and within `max_price_increase_pct` of the current one.
//   4. A model missing from the provider's list is first called: providers rename tiers and keep
//      the old name answering (DeepSeek listed `deepseek-v4-flash` as `deepseek-flash` from
//      2026-09-10 and the old name served 177 calls after that). Only a model that no longer
//      answers is replaced — by the newest priced family member within the price limit, else the
//      cheapest priced option, so the feature keeps working. A version-less tier name
//      (`deepseek-flash` for `deepseek-*-flash`) counts as the renamed successor, priced like it.
//   5. Pinned routes are left alone unless their model is retired.
// The caller (ai-model-watch) live-tests each eligible candidate before applying it.
//
// Pure — no Deno, no network — so the web test suite can pin it.
import { modelJsonText } from './model-json.ts'

export type Purpose = 'text' | 'vision'
export interface Price { in: number; out: number }
export interface RouteNow { model: string; fallbacks: string[]; pinned: boolean }

const NOT_CHAT = /(tts|audio|live|realtime|image|imagen|veo|lyria|banana|embed|aqa|learnlm|genie|antigravity|robotics|computer-use|translate|transcri|whisper|moderation|search|omni|decision|thinking|preview|exp\b|-exp|nano|-\d{2}-\d{4}$|\d{4}-\d{2}-\d{2}|\d{3,}$)/i
const VERSION_TOKEN = /^v?\d+(\.\d+)*$/i

/** `gemini-3.1-flash-lite` → `gemini-*-flash-lite`; a name without a version is its own family. */
export function modelFamily(id: string): string {
  return id.toLowerCase().split('-').map((t) => (VERSION_TOKEN.test(t) ? '*' : t)).join('-')
}

/** The first version token as numbers (`v4` → [4], `3.1` → [3, 1]); [] when there is none. */
export function modelVersion(id: string): number[] {
  const t = id.toLowerCase().split('-').find((x) => VERSION_TOKEN.test(x))
  return t ? t.replace(/^v/, '').split('.').map(Number) : []
}

export function compareVersions(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

/** A general chat model with a version — something a route may point at. */
export function isRouteCandidate(id: string): boolean {
  return !NOT_CHAT.test(id) && !/-latest$/i.test(id) && modelVersion(id).length > 0
}

/** Input-weighted price: our prompts are ~3:1 input to output (measured 1041/324 on cards). */
export function blendedPrice(p: Price): number {
  return p.in * 0.75 + p.out * 0.25
}

/** OpenRouter's public catalogue id for a provider's model. */
export function openrouterId(provider: string, model: string): string | null {
  const vendor: Record<string, string> = { gemini: 'google', deepseek: 'deepseek', openai: 'openai', xai: 'x-ai' }
  return vendor[provider] ? `${vendor[provider]}/${model}` : null
}

/** OpenRouter pricing (USD per token, as strings) → micro-USD per million tokens. */
export function priceFromOpenrouter(pricing: { prompt?: unknown; completion?: unknown } | undefined): Price | null {
  const i = Number(pricing?.prompt), o = Number(pricing?.completion)
  if (!Number.isFinite(i) || !Number.isFinite(o) || i < 0 || o < 0 || (i === 0 && o === 0)) return null
  return { in: Math.round(i * 1e12), out: Math.round(o * 1e12) }
}

export interface Eligible { model: string; price: Price; priceSource: 'table' | 'list' | 'carried' }
export interface Pending { model: string; reason: 'unpriced' | 'pricier' | 'unlisted_but_answering' | 'replacement_pricier' | 'cheaper'; price?: Price }
export interface Plan {
  /** keep: nothing to switch (fallbacks may still be tidied) · upgrade · retired: current model gone */
  action: 'keep' | 'upgrade' | 'retired' | 'retired_stuck'
  /** Try in order; apply the first that passes the live check. */
  eligible: Eligible[]
  /** Fallbacks to write with whichever model ends up primary (alive and priced only). */
  fallbacks: (primary: string) => string[]
  /** When nothing switches: the current fallbacks minus dead or unpriced ones — never additions. */
  tidy: string[]
  pending: Pending[]
  /** Live models this purpose will never route to — safe to acknowledge. */
  irrelevant: string[]
  /**
   * Other families at least 10% cheaper (and, for image reading, able to take an image): never
   * taken automatically — quality across families is not something a price can tell — but asked
   * for, so a cheaper option reaches a person the day it appears.
   */
  cheaper: Pending[]
}

export function planRoute(input: {
  current: RouteNow
  live: string[]
  prices: Record<string, Price>
  listPrices: Record<string, Price>
  maxIncreasePct: number
  /** Only asked when the current model is missing from the list: did it pass the live check? */
  currentAnswers?: boolean
  purpose?: Purpose
  /** Input modalities per model (OpenRouter's catalogue); used to keep image reading on image models. */
  modalities?: Record<string, string[]>
}): Plan {
  const { current, live, prices, listPrices, maxIncreasePct, currentAnswers, purpose = 'text', modalities = {} } = input
  const alive = new Set(live)
  const family = modelFamily(current.model)
  const priceOf = (m: string): Eligible | null =>
    prices[m] ? { model: m, price: prices[m], priceSource: 'table' }
      : listPrices[m] ? { model: m, price: listPrices[m], priceSource: 'list' } : null
  const members = live.filter((m) => isRouteCandidate(m) && modelFamily(m) === family)
    .sort((a, b) => compareVersions(modelVersion(b), modelVersion(a)))
  const tierName = family.replace('-*-', '-').replace(/^\*-|-\*$/g, '')
  const irrelevant = live.filter((m) => m !== current.model && !current.fallbacks.includes(m) && m !== tierName
    && !(isRouteCandidate(m) && modelFamily(m) === family))

  const tidy = current.fallbacks.filter((m) => m !== current.model && alive.has(m) && (prices[m] || listPrices[m]))
  const fallbacks = (primary: string) => {
    const out: string[] = []
    // The model we just left is proven: it goes first. Then the existing chain, then older
    // family members — all alive and priced (apply_ai_model_route drops unpriced ones too).
    for (const m of [current.model, ...current.fallbacks, ...members]) {
      if (m === primary || out.includes(m) || !alive.has(m)) continue
      if (!prices[m] && !listPrices[m]) continue
      out.push(m)
      if (out.length >= 3) break
    }
    return out
  }

  const now = prices[current.model]
  const withinLimit = (p: Price) => !!now && blendedPrice(p) <= blendedPrice(now) * (1 + maxIncreasePct / 100)
  const cheaper: Pending[] = !now || current.pinned ? [] : live
    .filter((m) => m !== current.model && !NOT_CHAT.test(m) && !/-latest$/i.test(m) && modelFamily(m) !== family)
    .filter((m) => purpose !== 'vision' || (modalities[m] ?? []).includes('image'))
    .map(priceOf)
    .filter((e): e is Eligible => !!e && blendedPrice(e.price) < blendedPrice(now) * 0.9)
    .sort((a, b) => blendedPrice(a.price) - blendedPrice(b.price))
    .slice(0, 3)
    .map((e) => ({ model: e.model, reason: 'cheaper' as const, price: e.price }))

  // 4. Missing from the list. Still answering → a rename, not a retirement: keep it, say so.
  if (!alive.has(current.model) && currentAnswers) {
    return { action: 'keep', eligible: [], fallbacks, tidy, pending: [{ model: current.model, reason: 'unlisted_but_answering' }], irrelevant, cheaper }
  }
  if (!alive.has(current.model)) {
    // The renamed tier (`deepseek-flash` for `deepseek-*-flash`) inherits the current price
    // when nothing better is known — it is the same product under a new name.
    const tierAlias = family.replace('-*-', '-').replace(/^\*-|-\*$/g, '')
    const options: Eligible[] = []
    for (const m of [...members, ...(alive.has(tierAlias) && tierAlias !== current.model ? [tierAlias] : []),
      ...current.fallbacks.filter((f) => alive.has(f))]) {
      if (options.some((o) => o.model === m)) continue
      const e = priceOf(m) ?? (m === tierAlias && now ? { model: m, price: now, priceSource: 'carried' as const } : null)
      if (e) options.push(e)
    }
    const inLimit = options.filter((o) => withinLimit(o.price))
    const rest = options.filter((o) => !withinLimit(o.price)).sort((a, b) => blendedPrice(a.price) - blendedPrice(b.price))
    const pending: Pending[] = inLimit.length ? [] : rest.slice(0, 1).map((o) => ({ model: o.model, reason: 'replacement_pricier' as const, price: o.price }))
    const eligible = [...inLimit, ...rest]
    return { action: eligible.length ? 'retired' : 'retired_stuck', eligible, fallbacks, tidy, pending, irrelevant, cheaper }
  }

  // 5. Pinned and alive: a human chose it.
  if (current.pinned) return { action: 'keep', eligible: [], fallbacks, tidy, pending: [], irrelevant, cheaper }

  // 3. Newer, priced, not too much dearer.
  const newer = members.filter((m) => compareVersions(modelVersion(m), modelVersion(current.model)) > 0)
  const eligible: Eligible[] = []
  const pending: Pending[] = []
  for (const m of newer) {
    const e = priceOf(m)
    if (!e) { pending.push({ model: m, reason: 'unpriced' }); continue }
    if (!withinLimit(e.price)) {
      pending.push({ model: m, reason: 'pricier', price: e.price })
      continue
    }
    eligible.push(e)
  }
  return { action: eligible.length ? 'upgrade' : 'keep', eligible, fallbacks, tidy, pending, irrelevant, cheaper }
}

/** Red card with «47» in white — the vision check asks for the colour AND the number, so it tests
 *  reading text in an image, which is what card photos need, not just seeing one. */
export const RED_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABACAIAAABqVuVZAAAAmElEQVR42u3bwQnAIAwFUCdx/6G6iw5Q6kFDFPvCv0rwXUIEy1OrDFIQAAIECBAgQIAACaBDgdqr5k5FFSBAgAABArRyscw5DQgQIECAAK20zwQK7wUIECBAgK4Bilo7j+UABAgQIEC/Asp8Bt2y9AICBAgQoGuA9g5jQIAAAQIECBAgQIAAAQLkK4IAAgQIECBAgAABks90uPDq9V6xr0gAAAAASUVORK5CYII='

/** The request body for the live check: tiny, JSON-only, the same shape real calls use. */
export function smokeRequest(purpose: Purpose, model: string, reasoningEffort?: string): Record<string, unknown> {
  const user = purpose === 'vision'
    ? [{ type: 'text', text: 'What is the background colour of this image, and what number is written on it? Answer as JSON {"color": "<one english word>", "number": <the number>}.' },
       { type: 'image_url', image_url: { url: RED_PNG_DATA_URL } }]
    : 'Add 2 and 3. Answer as JSON {"sum": <number>}.'
  return {
    model,
    messages: [{ role: 'system', content: 'You answer with one JSON object and nothing else.' }, { role: 'user', content: user }],
    response_format: { type: 'json_object' },
    // Room for a model that reasons before answering (gemma-4 writes a <thought> block first).
    max_tokens: 800,
    temperature: 0,
    ...(reasoningEffort ? { reasoning_effort: reasoningEffort } : {}),
  }
}

/** Did the model answer the live check correctly? */
export function smokePassed(purpose: Purpose, content: string): boolean {
  try {
    const j = JSON.parse(modelJsonText(content)) as Record<string, unknown>
    return purpose === 'vision' ? /red/i.test(String(j.color ?? '')) && Number(j.number) === 47 : Number(j.sum) === 5
  } catch {
    return false
  }
}

/**
 * The real image check: the card-from-photo prompt on a photo-like TOEIC page (10 words, small
 * print, slight tilt). A model passes when it returns cards naming at least 8 of the 10 words
 * within the provider's normal timeout. The «47» check above is what a model gets when this photo
 * cannot be fetched. Why: gemma-4-26b passed «47» and then timed out on every real card photo
 * (2026-12-10, run 48333633099) — a check that is easier than the job approves the wrong model.
 */
export const VISION_FIXTURE_URL =
  'https://raw.githubusercontent.com/asdscv/Reklue/develop/supabase/tests/fixtures/vision/toeic-day12.png'
export const VISION_FIXTURE_WORDS = [
  'negotiate', 'deadline', 'invoice', 'reimburse', 'inventory', 'postpone', 'attendee', 'budget', 'merger', 'applicant',
]

export function visionCardsPassed(content: string, minHits = 8): boolean {
  try {
    const j = JSON.parse(modelJsonText(content)) as { cards?: Array<{ field_values?: Record<string, unknown> }> }
    const text = (j.cards ?? []).map((c) => Object.values(c.field_values ?? {}).join(' ')).join(' ').toLowerCase()
    return VISION_FIXTURE_WORDS.filter((w) => text.includes(w)).length >= minHits
  } catch {
    return false
  }
}
