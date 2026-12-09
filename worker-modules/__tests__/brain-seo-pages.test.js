import { afterEach, describe, expect, it, vi } from 'vitest'
import worker from '../../worker.js'
import { matchBotRoute } from '../seo/page-registry.js'
import { handleBrainBot } from '../seo/handlers/brain.js'
import { handleGuideBot } from '../seo/handlers/guide.js'
import { handleSitemapStatic } from '../seo/sitemap.js'
import { handleRobots } from '../seo/robots.js'
import { buildLlmsTxt, buildLlmsFullTxt } from '../seo/llms.js'
import { BRAIN_GAME_IDS, brainGameInfo } from '../seo/brain-pages.js'
import { buildOrganizationJsonLd } from '../seo/json-ld.js'
import { APP_STORE_URL, PLAY_STORE_URL } from '../../packages/shared/lib/app-store-links.ts'

const BOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
const env = () => ({ ASSETS: { fetch: vi.fn(async () => new Response('spa', { status: 200, headers: { 'Content-Type': 'text/html' } })) } })
const schemas = (html) => [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1]))
// Same spirit as validateBrainArticle: game pages make no health / IQ / improvement claims.
const HEALTH = /치매|알츠하이머|dementia|alzheimer|認知症|\bIQ\b|ADHD|clinically proven|기억력(?:을|이|의)?\s*(?:향상|개선)|improv(?:e|es|ing) (?:your )?memory/i

afterEach(() => vi.unstubAllGlobals())

describe('brain game pages for crawlers', () => {
  it('routes the hub, every game and the guide', () => {
    expect(matchBotRoute('/brain')).toEqual({ type: 'brain', params: { gameId: null } })
    for (const id of BRAIN_GAME_IDS) expect(matchBotRoute(`/brain/play/${id}`)).toEqual({ type: 'brain', params: { gameId: id } })
    expect(matchBotRoute('/guide')).toEqual({ type: 'guide', params: {} })
  })

  it('a bot gets an indexable /brain/play/schulte page, not a 404', async () => {
    const res = await worker.fetch(new Request('https://reklue.com/brain/play/schulte', { headers: { 'user-agent': BOT } }), env())
    expect(res.status).toBe(200)
    expect(res.headers.get('X-Robots-Tag').startsWith('index')).toBe(true)
    const html = await res.text()
    const name = brainGameInfo('schulte', 'en').name
    expect(html).toContain(`<title>${name} — Free Online Brain Game, No Sign-up | Reklue</title>`)
    expect(html).toContain('<link rel="canonical" href="https://reklue.com/brain/play/schulte">')
    expect(html).toContain('hreflang="ko" href="https://reklue.com/brain/play/schulte?lang=ko"')
    expect(html).toContain('data-cta="play-free">Play now — no sign-up</a>')
    expect(html).not.toContain('/auth/login')
    const types = schemas(html).map((s) => s['@type'])
    expect(types).toEqual(expect.arrayContaining(['WebApplication', 'HowTo', 'FAQPage', 'BreadcrumbList', 'Organization']))
    const app = schemas(html).find((s) => s['@type'] === 'WebApplication')
    expect(app).toMatchObject({ name, url: 'https://reklue.com/brain/play/schulte', isAccessibleForFree: true, applicationCategory: 'GameApplication' })
    // Related games, the bridge to vocabulary study, and the rule cards from the app's own copy.
    expect(html).toContain('/brain/play/oddOneOut')
    expect(html).toContain('id="learn-next"')
    expect(html).toContain('https://reklue.com/vocabulary')
    expect(html).toContain('Rules that unlock as you level up')
    expect(html).not.toMatch(HEALTH)
  })

  it('writes the Korean page in Korean, and a minor locale as the English page with noindex', async () => {
    const ko = await handleBrainBot('codeBreak', new URL('https://reklue.com/brain/play/codeBreak?lang=ko'), {})
    const koHtml = await ko.text()
    expect(koHtml).toContain('<html lang="ko">')
    expect(koHtml).toContain('숫자 야구 게임 — 가입 없이 무료 온라인 두뇌 게임')
    expect(koHtml).toContain('바로 플레이 (가입 없이)')
    expect(koHtml).toContain('게임 다음엔 단어 학습')
    expect(koHtml).toContain('https://reklue.com/vocabulary/ko')
    expect(koHtml).toContain('<link rel="canonical" href="https://reklue.com/brain/play/codeBreak?lang=ko">')
    expect(koHtml).not.toMatch(HEALTH)
    const faq = schemas(koHtml).find((s) => s['@type'] === 'FAQPage')
    expect(faq.mainEntity.length).toBeGreaterThanOrEqual(3)
    expect(faq.mainEntity[0].name).toBe('숫자 야구 게임은 무료인가요? 가입해야 하나요?')

    const zh = await handleBrainBot('codeBreak', new URL('https://reklue.com/brain/play/codeBreak?lang=zh'), {})
    expect(zh.headers.get('X-Robots-Tag').startsWith('noindex')).toBe(true)
    expect(await zh.text()).toContain('<html lang="en">')
  })

  it('the hub lists all games; an unknown game is a 404 for bots', async () => {
    const hub = await (await handleBrainBot(null, new URL('https://reklue.com/brain'), {})).text()
    for (const id of BRAIN_GAME_IDS) expect(hub).toContain(`https://reklue.com/brain/play/${id}"`)
    expect(schemas(hub).find((s) => s['@type'] === 'ItemList').itemListElement).toHaveLength(BRAIN_GAME_IDS.length)
    expect(hub).not.toMatch(HEALTH)
    const res = await worker.fetch(new Request('https://reklue.com/brain/play/quickEye', { headers: { 'user-agent': BOT } }), env())
    expect(res.status).toBe(404)
  })

  it('links guide articles for the game when they exist', async () => {
    vi.stubGlobal('fetch', vi.fn(async (u) => {
      expect(u).toContain('tags=cs.')
      expect(decodeURIComponent(u)).toContain('{brain-game-codebreak}')
      return { ok: true, json: async () => [{ slug: 'bulls-and-cows-rules', title: 'Bulls and Cows rules', locale: 'en' }] }
    }))
    const html = await (await handleBrainBot('codeBreak', new URL('https://reklue.com/brain/play/codeBreak'), { SUPABASE_ANON_KEY: 'anon' })).text()
    expect(html).toContain('<a href="https://reklue.com/insight/bulls-and-cows-rules">Bulls and Cows rules</a>')
  })

  it('/guide renders the user guide for bots', async () => {
    const res = await handleGuideBot(new URL('https://reklue.com/guide?lang=ko'))
    const html = await res.text()
    expect(html).toContain('<h1>사용법 가이드</h1>')
    expect(html).toContain('{{필드이름}}') // template syntax is guide content, not a placeholder
    expect(schemas(html).map((s) => s['@type'])).toContain('TechArticle')
  })
})

describe('discovery: sitemap, robots, llms.txt, sameAs', () => {
  it('lists the brain pages and the guide in the static sitemap, per indexable language', async () => {
    const xml = await (await handleSitemapStatic()).text()
    expect(xml).toContain('<loc>https://reklue.com/brain</loc>')
    expect(xml).toContain('<loc>https://reklue.com/brain/play/schulte</loc>')
    expect(xml).toContain('<loc>https://reklue.com/brain/play/schulte?lang=ko</loc>')
    expect(xml).toContain('<loc>https://reklue.com/guide?lang=vi</loc>')
    expect(xml).not.toContain('brain/play/schulte?lang=zh')
  })

  it('lets GPTBot and other AI bots read /brain and /guide', async () => {
    const robots = await handleRobots({}).text()
    for (const bot of ['*', 'GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended']) {
      const block = robots.split(`User-agent: ${bot}\n`)[1].split('\n\n')[0]
      expect(block).toContain('Allow: /brain\n')
      expect(block).toContain('Allow: /brain/*')
      expect(block).toContain('Allow: /guide')
    }
  })

  it('llms.txt is generated from the catalogue: every game, word lists, current languages', async () => {
    const llms = buildLlmsTxt()
    for (const id of BRAIN_GAME_IDS) expect(llms).toContain(`https://reklue.com/brain/play/${id})`)
    expect(llms).toContain('without signing up')
    expect(llms).toContain('https://reklue.com/vocabulary/toeic-800')
    expect(llms).toContain('Japanese (ja)')
    expect(llms).not.toMatch(/published in English and Korean/)
    const full = buildLlmsFullTxt()
    expect(full).toContain('Rules:')
    expect(full).not.toMatch(HEALTH)
    const res = await worker.fetch(new Request('https://reklue.com/llms.txt'), env())
    expect(res.headers.get('Content-Type')).toContain('text/plain')
    expect(await res.text()).toBe(llms)
  })

  it('Organization sameAs carries only our real store listings', () => {
    expect(buildOrganizationJsonLd().sameAs).toEqual([APP_STORE_URL, PLAY_STORE_URL])
  })
})
