/**
 * The model autopilot (mig 295): which model a route moves to, and when it refuses to move.
 * The names are the real ones from the production watch on 2026-12-09.
 */
import { describe, it, expect } from 'vitest'
import {
  VISION_FIXTURE_WORDS, blendedPrice, isRouteCandidate, modelFamily, modelVersion, planRoute, priceFromOpenrouter, smokePassed, smokeRequest, visionCardsPassed,
} from '../../../../../supabase/functions/_shared/ai-model-autopilot.ts'
import { routeEnv, resolveModelChain } from '../../../../../supabase/functions/_shared/ai-providers.ts'

const lite = { in: 250000, out: 1500000 }

describe('families and versions', () => {
  it('a family is the name with its version taken out', () => {
    expect(modelFamily('gemini-3.1-flash-lite')).toBe('gemini-*-flash-lite')
    expect(modelFamily('gemini-3.8-flash-lite')).toBe('gemini-*-flash-lite')
    expect(modelFamily('gemini-3.8-flash')).toBe('gemini-*-flash')
    expect(modelFamily('deepseek-v4-flash')).toBe('deepseek-*-flash')
    expect(modelVersion('deepseek-v4-flash')).toEqual([4])
    expect(modelVersion('gemini-3.8-flash-lite')).toEqual([3, 8])
  })

  it('only general chat models with a version are candidates', () => {
    for (const m of ['gemini-3.8-flash-lite-tts', 'gemini-4-live', 'gemini-nano-banana-3', 'lyria-3.5', 'gemini-flash-lite-latest',
      'deepseek-flash', 'antigravity-preview-09-2026', 'gemini-3.8-live-extended-thinking', 'gemini-4-live-translate']) {
      expect(isRouteCandidate(m), m).toBe(false)
    }
    for (const m of ['gemini-3.8-flash-lite', 'gemini-3.8-flash', 'deepseek-v4-flash', 'deepseek-v5-flash']) {
      expect(isRouteCandidate(m), m).toBe(true)
    }
  })
})

describe('planRoute', () => {
  const live = ['gemini-3.1-flash-lite', 'gemini-3.8-flash-lite', 'gemini-3.8-flash', 'gemini-2.5-flash',
    'gemini-flash-lite-latest', 'gemini-3.8-flash-lite-tts', 'gemini-4-live']
  const current = { model: 'gemini-3.1-flash-lite', fallbacks: ['gemini-flash-lite-latest', 'gemini-2.5-flash'], pinned: false }
  const prices = { 'gemini-3.1-flash-lite': lite, 'gemini-flash-lite-latest': lite, 'gemini-2.5-flash': { in: 300000, out: 2500000 } }

  it('moves to the newer version in the same family when it is priced and not much dearer', () => {
    const plan = planRoute({ current, live, prices, listPrices: { 'gemini-3.8-flash-lite': { in: 300000, out: 1600000 } }, maxIncreasePct: 30 })
    expect(plan.action).toBe('upgrade')
    expect(plan.eligible.map((e) => e.model)).toEqual(['gemini-3.8-flash-lite'])
    expect(plan.eligible[0].priceSource).toBe('list')
    // The model it leaves is proven, so it leads the fallbacks.
    expect(plan.fallbacks('gemini-3.8-flash-lite')[0]).toBe('gemini-3.1-flash-lite')
    // Never a different tier: 3.8-flash is newer but another family.
    expect(plan.eligible.some((e) => e.model === 'gemini-3.8-flash')).toBe(false)
    expect(plan.irrelevant).toContain('gemini-4-live')
    expect(plan.irrelevant).toContain('gemini-3.8-flash-lite-tts')
  })

  it('does not move to an unpriced model, and says so', () => {
    const plan = planRoute({ current, live, prices, listPrices: {}, maxIncreasePct: 30 })
    expect(plan.action).toBe('keep')
    expect(plan.pending).toEqual([{ model: 'gemini-3.8-flash-lite', reason: 'unpriced' }])
  })

  it('does not move when the newer model costs more than the limit', () => {
    const dear = { in: 1000000, out: 6000000 }
    const plan = planRoute({ current, live, prices, listPrices: { 'gemini-3.8-flash-lite': dear }, maxIncreasePct: 30 })
    expect(plan.action).toBe('keep')
    expect(plan.pending[0]).toMatchObject({ model: 'gemini-3.8-flash-lite', reason: 'pricier' })
    expect(blendedPrice(dear)).toBeGreaterThan(blendedPrice(lite) * 1.3)
  })

  it('leaves a pinned route alone while its model is alive', () => {
    const plan = planRoute({ current: { ...current, pinned: true }, live, prices, listPrices: { 'gemini-3.8-flash-lite': lite }, maxIncreasePct: 30 })
    expect(plan.action).toBe('keep')
    expect(plan.eligible).toEqual([])
  })

  it('replaces a retired model at once, even when pinned, and drops dead fallbacks', () => {
    const gone = ['gemini-3.8-flash-lite', 'gemini-2.5-flash', 'gemini-flash-lite-latest']
    const plan = planRoute({ current: { ...current, pinned: true }, live: gone, prices, listPrices: { 'gemini-3.8-flash-lite': lite }, maxIncreasePct: 0 })
    expect(plan.action).toBe('retired')
    expect(plan.eligible[0].model).toBe('gemini-3.8-flash-lite')
    expect(plan.fallbacks('gemini-3.8-flash-lite')).not.toContain('gemini-3.1-flash-lite')
  })

  it('a deepseek route stays put when nothing newer exists (production today)', () => {
    const plan = planRoute({
      current: { model: 'deepseek-v4-flash', fallbacks: ['deepseek-v4-pro'], pinned: false },
      live: ['deepseek-v4-flash', 'deepseek-v4-pro', 'deepseek-flash'],
      prices: { 'deepseek-v4-flash': { in: 270000, out: 1100000 }, 'deepseek-v4-pro': { in: 540000, out: 2200000 } },
      listPrices: {}, maxIncreasePct: 30,
    })
    expect(plan.action).toBe('keep')
    expect(plan.fallbacks('deepseek-v4-flash')).toEqual(['deepseek-v4-pro'])
  })
})

describe('prices and the live check', () => {
  it('reads OpenRouter per-token USD as micro-USD per million tokens', () => {
    expect(priceFromOpenrouter({ prompt: '0.00000025', completion: '0.0000015' })).toEqual({ in: 250000, out: 1500000 })
    expect(priceFromOpenrouter({ prompt: '0', completion: '0' })).toBeNull()
    expect(priceFromOpenrouter(undefined)).toBeNull()
  })

  it('asks for JSON and checks the answer', () => {
    expect(smokeRequest('text', 'm', 'none')).toMatchObject({ model: 'm', response_format: { type: 'json_object' }, reasoning_effort: 'none' })
    expect(smokePassed('text', '{"sum": 5}')).toBe(true)
    expect(smokePassed('text', '{"sum": 6}')).toBe(false)
    expect(smokePassed('vision', '```json\n{"color":"Red","number":47}\n```')).toBe(true)
    // Seeing the colour is not enough — it has to read the number written on the card.
    expect(smokePassed('vision', '{"color":"red","number":41}')).toBe(false)
    expect(smokePassed('vision', '{"color":"red"}')).toBe(false)
    expect(smokePassed('vision', 'not json')).toBe(false)
  })
})

describe('routeEnv', () => {
  const env = (o: Record<string, string>) => (k: string) => o[k]

  it('lays the route over the model keys only, for the provider the env configures', () => {
    const base = env({ AI_GENERATION_PROVIDER: 'deepseek', AI_GENERATION_PROVIDER_KEY: 'k', AI_GENERATION_MODEL: 'deepseek-v4-flash',
      AI_VISION_PROVIDER: 'gemini', AI_VISION_PROVIDER_KEY: 'g', AI_VISION_MODEL: 'gemini-3.1-flash-lite' })
    const e = routeEnv(base, [
      { purpose: 'text', provider: 'deepseek', model: 'deepseek-v5-flash', fallbacks: ['deepseek-v4-flash'] },
      { purpose: 'vision', provider: 'gemini', model: 'gemini-3.8-flash-lite', fallbacks: [] },
    ])
    expect(resolveModelChain('text', e).map((m) => m.model)).toEqual(['deepseek-v5-flash', 'deepseek-v4-flash'])
    expect(resolveModelChain('vision', e).map((m) => m.model)).toEqual(['gemini-3.8-flash-lite'])
    expect(e('AI_GENERATION_PROVIDER_KEY')).toBe('k')
  })

  it('ignores a route for a provider the env no longer uses, and an empty table changes nothing', () => {
    const base = env({ AI_GENERATION_PROVIDER: 'deepseek', AI_GENERATION_PROVIDER_KEY: 'k', AI_GENERATION_MODEL: 'deepseek-v4-flash' })
    const e = routeEnv(base, [{ purpose: 'text', provider: 'gemini', model: 'gemini-3.8-flash-lite', fallbacks: [] }])
    expect(resolveModelChain('text', e)[0].model).toBe('deepseek-v4-flash')
    expect(resolveModelChain('text', routeEnv(base, []))[0].model).toBe('deepseek-v4-flash')
  })
})

describe('missing from the list (production, 2026-12-09)', () => {
  // DeepSeek listed `deepseek-v4-flash` as `deepseek-flash` from 2026-09-10; the old name kept answering.
  const live = ['deepseek-v4-pro', 'deepseek-flash']
  const prices = { 'deepseek-v4-flash': { in: 270000, out: 1100000 }, 'deepseek-v4-pro': { in: 540000, out: 2200000 } }
  const current = { model: 'deepseek-v4-flash', fallbacks: ['deepseek-v4-pro'], pinned: false }

  it('keeps a model that still answers, and reports it instead of moving to a dearer one', () => {
    const plan = planRoute({ current, live, prices, listPrices: {}, maxIncreasePct: 30, currentAnswers: true })
    expect(plan.action).toBe('keep')
    expect(plan.pending).toEqual([{ model: 'deepseek-v4-flash', reason: 'unlisted_but_answering' }])
    expect(plan.fallbacks('deepseek-v4-flash')).toEqual(['deepseek-v4-pro'])
    expect(plan.irrelevant).not.toContain('deepseek-flash')
  })

  it('when it really stops answering, the renamed tier takes over at the same price before the 2x pro', () => {
    const plan = planRoute({ current, live, prices, listPrices: {}, maxIncreasePct: 30, currentAnswers: false })
    expect(plan.action).toBe('retired')
    expect(plan.eligible[0]).toMatchObject({ model: 'deepseek-flash', priceSource: 'carried', price: prices['deepseek-v4-flash'] })
    expect(plan.eligible[1].model).toBe('deepseek-v4-pro')
  })

  it('with only dearer replacements, the cheapest goes first and the overrun is reported', () => {
    const plan = planRoute({ current, live: ['deepseek-v4-pro'], prices, listPrices: {}, maxIncreasePct: 30, currentAnswers: false })
    expect(plan.action).toBe('retired')
    expect(plan.eligible.map((e) => e.model)).toEqual(['deepseek-v4-pro'])
    expect(plan.pending[0]).toMatchObject({ model: 'deepseek-v4-pro', reason: 'replacement_pricier' })
  })
})

describe('tidy (no switch)', () => {
  it('only removes dead or unpriced fallbacks, never adds family members (production 2026-12-09)', () => {
    const plan = planRoute({
      current: { model: 'gemini-3.1-flash-lite', fallbacks: ['gemini-flash-lite-latest', 'gemini-2.0-flash-lite'], pinned: false },
      live: ['gemini-3.1-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite'],
      prices: { 'gemini-3.1-flash-lite': lite, 'gemini-flash-lite-latest': lite, 'gemini-2.5-flash-lite': { in: 100000, out: 400000 }, 'gemini-2.0-flash-lite': { in: 75000, out: 300000 } },
      listPrices: {}, maxIncreasePct: 30,
    })
    expect(plan.action).toBe('keep')
    expect(plan.tidy).toEqual(['gemini-flash-lite-latest'])
  })
})

describe('image reading on gemma, cheaper options (production 2026-12-09)', () => {
  const gemma = { in: 90000, out: 270000 }
  const live = ['gemma-4-26b-a4b-it', 'gemma-4-31b-it', 'gemma-5-26b-a4b-it', 'gemini-3.1-flash-lite', 'gemma-6-2b-it', 'gemini-3.5-flash-lite-tts']
  const current = { model: 'gemma-4-26b-a4b-it', fallbacks: ['gemini-3.1-flash-lite'], pinned: false }

  it('gemma is a normal family now: a newer 26b-a4b at a similar price is taken automatically', () => {
    const plan = planRoute({ current, live, prices: { 'gemma-4-26b-a4b-it': gemma, 'gemini-3.1-flash-lite': lite },
      listPrices: { 'gemma-5-26b-a4b-it': { in: 100000, out: 300000 } }, maxIncreasePct: 30, purpose: 'vision' })
    expect(plan.action).toBe('upgrade')
    expect(plan.eligible[0].model).toBe('gemma-5-26b-a4b-it')
  })

  it('asks about a cheaper model from another family only when it can read images', () => {
    const listPrices = { 'gemma-6-2b-it': { in: 20000, out: 40000 }, 'gemma-4-31b-it': { in: 200000, out: 400000 } }
    const withImage = planRoute({ current, live, prices: { 'gemma-4-26b-a4b-it': gemma, 'gemini-3.1-flash-lite': lite }, listPrices,
      maxIncreasePct: 30, purpose: 'vision', modalities: { 'gemma-6-2b-it': ['text', 'image'] } })
    expect(withImage.cheaper).toEqual([{ model: 'gemma-6-2b-it', reason: 'cheaper', price: { in: 20000, out: 40000 } }])
    // Same model without image input: not offered for image reading.
    const textOnly = planRoute({ current, live, prices: { 'gemma-4-26b-a4b-it': gemma }, listPrices,
      maxIncreasePct: 30, purpose: 'vision', modalities: { 'gemma-6-2b-it': ['text'] } })
    expect(textOnly.cheaper).toEqual([])
    // Dearer ones are never «cheaper».
    expect(withImage.cheaper.some((c) => c.model === 'gemma-4-31b-it')).toBe(false)
  })

  it('a pinned route is not offered cheaper alternatives', () => {
    const plan = planRoute({ current: { ...current, pinned: true }, live, prices: { 'gemma-4-26b-a4b-it': gemma },
      listPrices: { 'gemma-6-2b-it': { in: 20000, out: 40000 } }, maxIncreasePct: 30, purpose: 'vision', modalities: { 'gemma-6-2b-it': ['image'] } })
    expect(plan.cheaper).toEqual([])
  })
})

describe('the real image check (2026-12-10)', () => {
  it('passes only when the cards name at least 8 of the 10 words on the TOEIC page', () => {
    const cards = (words: string[]) => JSON.stringify({ cards: words.map((w) => ({ field_values: { front: w, back: '뜻' } })) })
    expect(visionCardsPassed(cards(VISION_FIXTURE_WORDS))).toBe(true)
    expect(visionCardsPassed(cards(VISION_FIXTURE_WORDS.slice(0, 8)))).toBe(true)
    expect(visionCardsPassed(cards(VISION_FIXTURE_WORDS.slice(0, 7)))).toBe(false)
    expect(visionCardsPassed('<thought>reading…</thought>' + cards(VISION_FIXTURE_WORDS))).toBe(true)
    expect(visionCardsPassed('')).toBe(false)
  })
})
