// The static pages (brain games, guide, vocabulary hubs, landing, insight index) have no publish
// event to hang an IndexNow call on — they change when a deploy adds or renames one. So the daily
// cron hashes the list /sitemap-static.xml serves and submits it when the hash differs from the
// last submitted one. Bing's index feeds ChatGPT search and Copilot, so a new game page reaching it
// the day it ships is the GEO lever, not just SEO.
//
// The last hash lives in the Cache API (no KV here). An evicted entry means one extra
// resubmission of unchanged URLs — harmless, and far rarer than a weekly blanket resubmit.
import { submitToIndexNow } from './indexnow.js'
import { staticSitemapUrls } from './seo/sitemap.js'
import { info, warn } from './logger.js'

const HASH_KEY = 'https://reklue.com/__internal/indexnow-static-hash'
const MAX_PER_CALL = 10_000

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export async function submitStaticUrlsIfChanged(env, { cache = globalThis.caches?.default, urls = staticSitemapUrls() } = {}) {
  if (!env.INDEXNOW_KEY) return { submitted: 0, reason: 'no_key' }
  try {
    const hash = await sha256(urls.join('\n'))
    const previous = cache ? await cache.match(HASH_KEY) : null
    if (previous && (await previous.text()) === hash) return { submitted: 0, reason: 'unchanged' }
    for (let i = 0; i < urls.length; i += MAX_PER_CALL) {
      await submitToIndexNow(env, urls.slice(i, i + MAX_PER_CALL))
    }
    if (cache) {
      await cache.put(HASH_KEY, new Response(hash, { headers: { 'Cache-Control': 'public, max-age=31536000' } }))
    }
    info('IndexNow: static pages submitted', { count: urls.length })
    return { submitted: urls.length, reason: previous ? 'changed' : 'first' }
  } catch (err) {
    warn('IndexNow static submission failed', { error: err?.message })
    return { submitted: 0, reason: 'error' }
  }
}
