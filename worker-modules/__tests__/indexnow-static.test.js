import { describe, it, expect, vi, afterEach } from 'vitest'
import { submitStaticUrlsIfChanged } from '../indexnow-static.js'
import { staticSitemapUrls } from '../seo/sitemap.js'

function memoryCache() {
  const store = new Map()
  return {
    match: async (k) => (store.has(k) ? new Response(store.get(k)) : undefined),
    put: async (k, res) => { store.set(k, await res.text()) },
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('IndexNow for static pages', () => {
  it('lists the new brain game and guide pages among the static URLs', () => {
    const urls = staticSitemapUrls()
    expect(urls).toContain('https://reklue.com/brain/play/schulte')
    expect(urls).toContain('https://reklue.com/brain?lang=ko')
    expect(urls).toContain('https://reklue.com/guide')
    expect(urls).toContain('https://reklue.com/vocabulary')
  })

  it('submits once, skips while unchanged, submits again when the list changes', async () => {
    const fetch = vi.fn(async () => ({ status: 200 }))
    vi.stubGlobal('fetch', fetch)
    const cache = memoryCache()
    const env = { INDEXNOW_KEY: 'k' }
    const urls = ['https://reklue.com/a', 'https://reklue.com/b']

    expect((await submitStaticUrlsIfChanged(env, { cache, urls })).reason).toBe('first')
    const calls = fetch.mock.calls.length
    expect(calls).toBeGreaterThan(0)
    expect(JSON.parse(fetch.mock.calls[0][1].body).urlList).toEqual(urls)

    expect((await submitStaticUrlsIfChanged(env, { cache, urls })).reason).toBe('unchanged')
    expect(fetch.mock.calls.length).toBe(calls)

    expect((await submitStaticUrlsIfChanged(env, { cache, urls: [...urls, 'https://reklue.com/c'] })).reason).toBe('changed')
    expect(fetch.mock.calls.length).toBeGreaterThan(calls)
  })

  it('does nothing without a key', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    expect((await submitStaticUrlsIfChanged({}, { cache: memoryCache(), urls: ['https://reklue.com/a'] })).reason).toBe('no_key')
    expect(fetch).not.toHaveBeenCalled()
  })
})
