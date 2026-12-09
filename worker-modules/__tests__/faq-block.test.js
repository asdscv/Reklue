import { afterEach, describe, expect, it, vi } from 'vitest'
import { validateContentBlocks, enrichCtaUrls } from '../content-schema.js'
import { renderBlocksToHtml, faqItemsFromBlocks, directBrainCtaUrl } from '../seo/content-renderer.js'
import { handleContentDetailBot } from '../seo/handlers/content-detail.js'
import { validateBrainArticle } from '../brain-content.js'
import { planComparisonTopic, COMPARISON_GUIDES } from '../keyword-planner.js'
import { buildPrompt } from '../prompt-builder.js'

const p = (text) => ({ type: 'paragraph', props: { text } })
const faq = (items, extra = {}) => ({ type: 'faq', props: { title: 'FAQ', items, ...extra } })
const QA = [
  { question: 'How long is a TOEIC Part 5 question?', answer: 'One sentence with a blank; you pick the word that fits.' },
  { question: 'How many words should I learn a day?', answer: 'Start with a number you can review every day, such as **twenty**.' },
]
const blocks = (...middle) => [
  { type: 'hero', props: { title: 'TOEIC Part 5' } }, p('Direct answer.'), ...middle, p('More.'), p('Wrap.'), p('End.'),
  { type: 'cta', props: { title: 'Start', description: 'd', buttonText: 'Go', buttonUrl: '/auth/login' } },
]

afterEach(() => vi.unstubAllGlobals())

describe('faq content block', () => {
  it('validates, strips markdown, and rejects malformed or duplicate FAQs', () => {
    const ok = blocks(faq(structuredClone(QA)))
    expect(validateContentBlocks(ok)).toEqual({ valid: true, errors: [] })
    expect(ok[2].props.items[1].answer).toBe('Start with a number you can review every day, such as twenty.')
    expect(validateContentBlocks(blocks(faq([QA[0]]))).valid).toBe(false)
    expect(validateContentBlocks(blocks(faq([QA[0], { question: 'Q?' }]))).valid).toBe(false)
    const twice = validateContentBlocks(blocks(faq(structuredClone(QA)), faq(structuredClone(QA))))
    expect(twice.errors).toContain('at most one faq block')
  })

  it('renders visible Q&A for crawlers and yields FAQPage JSON-LD on the article page', async () => {
    expect(renderBlocksToHtml([faq(QA)])).toContain(`<h3>${QA[0].question}</h3><p>${QA[0].answer}</p>`)
    expect(faqItemsFromBlocks([faq(QA)])).toEqual(QA.map((x) => ({ q: x.question, a: x.answer })))
    const article = {
      slug: 'toeic-part-5', locale: 'en', title: 'TOEIC Part 5', meta_title: 'TOEIC Part 5 | Reklue', meta_description: 'd',
      content_blocks: blocks(faq(QA)), tags: ['toeic'], reading_time_minutes: 5,
      published_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z',
    }
    vi.stubGlobal('fetch', vi.fn(async (u) => {
      if (u.includes('neq')) return { ok: true, json: async () => [] }
      if (u.includes('select=locale')) return { ok: true, json: async () => [{ locale: 'en' }] }
      return { ok: true, json: async () => [article] }
    }))
    const res = await handleContentDetailBot('toeic-part-5', new URL('https://reklue.com/insight/toeic-part-5'),
      { SUPABASE_ANON_KEY: 'anon', SUPABASE_URL: 'https://x.supabase.co' })
    const html = await res.text()
    const schemas = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]))
    const faqLd = schemas.find((s) => s['@type'] === 'FAQPage')
    expect(faqLd.mainEntity.map((q) => q.name)).toEqual(QA.map((x) => x.question))
  })

  it('a brain guide FAQ is held to the same no-health-claims rule', () => {
    const article = { title: 't', content_blocks: blocks(faq([QA[0], { question: 'Does it help?', answer: 'It will improve your memory.' }])) }
    expect(validateBrainArticle(article, { brainGuide: 'schulte' })).not.toEqual([])
  })

  it('the generation prompt asks for one FAQ block and a direct-answer opening', () => {
    const { system } = buildPrompt({ category: 'c', titleHint: 't', keywords: ['k'], tags: ['x'], audience: 'a' }, 'en')
    expect(system).toContain('**faq**')
    expect(system).toContain('Include exactly one "faq" block')
    expect(system).toContain('The block right after the hero MUST be a "paragraph"')
  })
})

describe('brain CTAs open the game, not the login page', () => {
  it('unwraps stored login redirects and enriches new guides with the direct path', () => {
    expect(directBrainCtaUrl('/auth/login?redirect=%2Fbrain%2Fplay%2Fschulte&utm_source=blog')).toBe('/brain/play/schulte?utm_source=blog')
    expect(directBrainCtaUrl('/auth/login?redirect=%2Fdecks')).toBe('/auth/login?redirect=%2Fdecks')
    const html = renderBlocksToHtml([{ type: 'cta', props: { title: 't', description: 'd', buttonText: 'Play', buttonUrl: '/auth/login?redirect=%2Fbrain%2Fplay%2Fschulte' } }])
    expect(html).toContain('href="/brain/play/schulte"')
    const a = { slug: 'schulte-rules', content_blocks: [{ type: 'cta', props: { buttonUrl: '/auth/login' } }] }
    enrichCtaUrls(a, 'ko', 'schulte')
    expect(a.content_blocks[0].props.buttonUrl.startsWith('/brain/play/schulte?utm_source=')).toBe(true)
  })
})

describe('comparison fallback topics', () => {
  it('plans the next unwritten method-comparison query, never naming another app', async () => {
    const db = { getPlannedArticles: async () => [{ target_query: COMPARISON_GUIDES[0].query }] }
    const topic = await planComparisonTopic(db)
    expect(topic.targetQuery).toBe(COMPARISON_GUIDES[1].query)
    expect(topic.format).toBe('comparison')
    for (const g of COMPARISON_GUIDES) expect(g.query).not.toMatch(/anki|quizlet|memrise|duolingo|클래스카드|암기고래/i)
    const done = { getPlannedArticles: async () => COMPARISON_GUIDES.map((g) => ({ target_query: g.query })) }
    expect(await planComparisonTopic(done)).toBeNull()
  })
})
