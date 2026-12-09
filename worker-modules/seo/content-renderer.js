import { brainGuide, brainGuidePath, brainCtaCopy } from '../../packages/shared/lib/brain-content.ts'
import { escapeHtml } from './helpers.js'
import { APP_STORE_URL, playStoreUrlWithReferrer } from '../../packages/shared/lib/app-store-links.ts'

/** Question/answer pairs from an article's faq blocks (shape-checked; empty entries dropped). */
export function faqItemsFromBlocks(blocks) {
  const out = []
  for (const block of blocks || []) {
    if (block?.type !== 'faq' || !Array.isArray(block.props?.items)) continue
    for (const it of block.props.items) {
      const q = typeof it?.question === 'string' ? it.question.trim() : ''
      const a = typeof it?.answer === 'string' ? it.answer.trim() : ''
      if (q && a) out.push({ q, a })
    }
  }
  return out
}

/**
 * Older brain-guide CTAs were stored as /auth/login?redirect=/brain/play/<game>. The games no
 * longer need an account, so unwrap those to the game itself (keeping the UTM parameters).
 */
export function directBrainCtaUrl(url) {
  if (typeof url !== 'string' || !url.startsWith('/auth/login?')) return url
  const params = new URLSearchParams(url.slice('/auth/login?'.length))
  const redirect = params.get('redirect') || ''
  if (!/^\/brain(\/play\/[A-Za-z]+)?$/.test(redirect)) return url
  params.delete('redirect')
  const rest = params.toString()
  return rest ? `${redirect}?${rest}` : redirect
}

export function renderBlocksToHtml(blocks, { articleTitle, deckLink } = {}) {
  const parts = []
  for (const block of blocks) {
    if (!block.props) continue
    const p = block.props
    switch (block.type) {
      case 'heading':
        parts.push(`<h2>${escapeHtml(p.text)}</h2>`)
        break
      case 'paragraph':
        parts.push(`<p>${escapeHtml(p.text)}</p>`)
        break
      case 'blockquote':
        parts.push(`<blockquote><p>${escapeHtml(p.text)}</p>${p.attribution ? `<footer>— ${escapeHtml(p.attribution)}</footer>` : ''}</blockquote>`)
        break
      case 'statistics':
        if (p.items) {
          parts.push('<dl>' + p.items.map((it) => `<dt>${escapeHtml(it.label || '')}</dt><dd>${escapeHtml(it.value || '')}</dd>`).join('') + '</dl>')
        }
        break
      case 'feature_cards':
        if (p.items) {
          parts.push('<ul>' + p.items.map((it) => `<li><strong>${escapeHtml(it.title || '')}</strong>: ${escapeHtml(it.description || '')}</li>`).join('') + '</ul>')
        }
        break
      case 'numbered_list':
        if (p.items) {
          parts.push('<ol>' + p.items.map((it) => `<li><strong>${escapeHtml(it.heading || '')}</strong> ${escapeHtml(it.description || '')}</li>`).join('') + '</ol>')
        }
        break
      case 'highlight_box':
        parts.push(`<aside><h3>${escapeHtml(p.title || '')}</h3><p>${escapeHtml(p.description || '')}</p></aside>`)
        break
      case 'image': {
        const alt = p.alt || p.caption || articleTitle || ''
        parts.push(`<figure>${p.src ? `<img src="${escapeHtml(p.src)}" alt="${escapeHtml(alt)}" loading="lazy">` : ''}${p.caption ? `<figcaption>${escapeHtml(p.caption)}</figcaption>` : ''}</figure>`)
        break
      }
      case 'app_cta': {
        const play = playStoreUrlWithReferrer({ source: 'blog', medium: 'app_cta', campaign: p.campaign || '', content: p.position })
        const guide = brainGuide(p.brainGuide)
        const copy = brainCtaCopy(p.locale || 'en')
        // Brain games are playable without an account — send readers straight to the game.
        const brain = guide ? `<h3>${escapeHtml(copy.title)}</h3><p>${escapeHtml(copy.description)}</p><a href="${escapeHtml(brainGuidePath(guide.id))}?utm_source=blog&amp;utm_medium=app_cta&amp;utm_campaign=${encodeURIComponent(p.campaign || '')}">${escapeHtml(copy.button)}</a> · ` : ''
        const deck = !guide && deckLink ? `<a href="${escapeHtml(deckLink.href)}">${escapeHtml(deckLink.label)}</a> · ` : ''
        parts.push(`<aside>${brain}${deck}<a href="${escapeHtml(APP_STORE_URL)}">App Store</a> · <a href="${escapeHtml(play)}">Google Play</a></aside>`)
        break
      }
      case 'faq': {
        const items = faqItemsFromBlocks([block])
        if (items.length) {
          parts.push(`<section class="faq">${p.title ? `<h2>${escapeHtml(p.title)}</h2>` : ''}${items.map((f) => `<h3>${escapeHtml(f.q)}</h3><p>${escapeHtml(f.a)}</p>`).join('')}</section>`)
        }
        break
      }
      case 'cta':
        parts.push(`<section><h3>${escapeHtml(p.title || '')}</h3><p>${escapeHtml(p.description || '')}</p>${p.buttonUrl ? `<a href="${escapeHtml(directBrainCtaUrl(p.buttonUrl))}">${escapeHtml(p.buttonText || 'Learn More')}</a>` : ''}</section>`)
        break
      default:
        // hero block — extract title/subtitle
        if (p.title) parts.push(`<p><strong>${escapeHtml(p.title)}</strong></p>`)
        if (p.subtitle) parts.push(`<p>${escapeHtml(p.subtitle)}</p>`)
        if (p.description) parts.push(`<p>${escapeHtml(p.description)}</p>`)
        if (p.text) parts.push(`<p>${escapeHtml(p.text)}</p>`)
        break
    }
  }
  return parts.join('\n')
}

export function extractPlainTextFromBlocks(blocks) {
  const texts = []
  for (const block of blocks) {
    if (!block.props) continue
    const p = block.props
    if (p.text) texts.push(p.text)
    if (p.title) texts.push(p.title)
    if (p.subtitle) texts.push(p.subtitle)
    if (p.description) texts.push(p.description)
    if (p.items) {
      for (const item of p.items) {
        if (item.label) texts.push(item.label)
        if (item.value) texts.push(item.value)
        if (item.heading) texts.push(item.heading)
        if (item.description) texts.push(item.description)
        if (item.title) texts.push(item.title)
        if (item.question) texts.push(item.question)
        if (item.answer) texts.push(item.answer)
      }
    }
  }
  return texts.join(' ')
}
