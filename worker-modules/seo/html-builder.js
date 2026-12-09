import {
  SITE_URL,
  BRAND_NAME,
  TWITTER_HANDLE,
  DEFAULT_OG_IMAGE,
  OG_IMAGE_WIDTH,
  OG_IMAGE_HEIGHT,
  OG_LOCALE_MAP,
  ROBOTS_INDEX,
} from './constants.js'
import {
  escapeHtml,
  buildHreflangTags,
  buildOgLocaleAlternates,
  buildCommonHead,
  localizedUrl,
} from './helpers.js'
import { isIndexable } from '../locale-policy.js'

// One menu on every crawler page: each hub is a click from anywhere, so crawlers (and answer
// engines that follow links) reach the games, word lists and articles from whichever page they
// landed on. Labels follow the page language; links keep ?lang= only for indexable locales.
const SITE_NAV_LABELS = {
  en: ['Reklue', 'Brain games', 'Vocabulary lists', 'Study insights', 'How to use'],
  ko: ['Reklue', '두뇌 게임', '단어장', '학습 인사이트', '사용 가이드'],
  ja: ['Reklue', '脳トレゲーム', '単語帳', '学習インサイト', '使い方'],
  vi: ['Reklue', 'Trò chơi trí não', 'Danh sách từ vựng', 'Góc học tập', 'Hướng dẫn'],
  zh: ['Reklue', '脑力游戏', '词汇表', '学习洞察', '使用指南'],
  th: ['Reklue', 'เกมฝึกสมอง', 'รายการคำศัพท์', 'บทความการเรียน', 'วิธีใช้'],
  id: ['Reklue', 'Game otak', 'Daftar kosakata', 'Wawasan belajar', 'Cara pakai'],
  es: ['Reklue', 'Juegos mentales', 'Listas de vocabulario', 'Ideas de estudio', 'Cómo usar'],
}

export function buildSiteNav(lang) {
  const labels = SITE_NAV_LABELS[lang] || SITE_NAV_LABELS.en
  const loc = isIndexable(lang) ? lang : 'en'
  const links = [
    [localizedUrl('/landing', loc), labels[0]],
    [localizedUrl('/brain', loc), labels[1]],
    [`${SITE_URL}/vocabulary`, labels[2]],
    [localizedUrl('/insight', loc), labels[3]],
    [localizedUrl('/guide', loc), labels[4]],
  ]
  return `<header><nav aria-label="site">${links.map(([href, label]) => `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`).join(' · ')}</nav></header>`
}

export function buildHtmlDocument({ lang, head, body, robots = ROBOTS_INDEX }) {
  return `<!DOCTYPE html>
<html lang="${escapeHtml(lang)}">
<head>
${buildCommonHead(lang, robots)}
${head}
</head>
<body>
${buildSiteNav(lang)}
${body}
</body>
</html>`
}

export function buildMetaTags({
  title,
  description,
  ogType = 'website',
  ogUrl,
  ogImage,
  locale,
  canonical,
  keywords,
  articleMeta,
}) {
  const img = ogImage || DEFAULT_OG_IMAGE
  const lang = locale || 'en'
  const parts = []

  parts.push(`<title>${escapeHtml(title)}</title>`)
  parts.push(`<meta name="description" content="${escapeHtml(description)}">`)

  if (keywords) {
    parts.push(`<meta name="keywords" content="${escapeHtml(keywords)}">`)
  }

  // Open Graph
  parts.push(`<meta property="og:title" content="${escapeHtml(title)}">`)
  parts.push(`<meta property="og:description" content="${escapeHtml(description)}">`)
  parts.push(`<meta property="og:type" content="${ogType}">`)
  if (ogUrl) {
    parts.push(`<meta property="og:url" content="${escapeHtml(ogUrl)}">`)
  }
  parts.push(`<meta property="og:image" content="${escapeHtml(img)}">`)
  parts.push(`<meta property="og:image:width" content="${OG_IMAGE_WIDTH}">`)
  parts.push(`<meta property="og:image:height" content="${OG_IMAGE_HEIGHT}">`)
  parts.push(`<meta property="og:image:alt" content="${escapeHtml(title)}">`)
  parts.push(`<meta property="og:site_name" content="${BRAND_NAME}">`)
  parts.push(`<meta property="og:locale" content="${OG_LOCALE_MAP[lang] || 'en_US'}">`)
  parts.push(buildOgLocaleAlternates(lang))

  // Article-specific meta
  if (articleMeta) {
    if (articleMeta.publishedTime) {
      parts.push(`<meta property="article:published_time" content="${escapeHtml(articleMeta.publishedTime)}">`)
    }
    if (articleMeta.modifiedTime) {
      parts.push(`<meta property="article:modified_time" content="${escapeHtml(articleMeta.modifiedTime)}">`)
    }
    if (articleMeta.section) {
      parts.push(`<meta property="article:section" content="${escapeHtml(articleMeta.section)}">`)
    }
    if (articleMeta.author) {
      parts.push(`<meta property="article:author" content="${escapeHtml(articleMeta.author)}">`)
    }
    if (articleMeta.tags) {
      for (const tag of articleMeta.tags) {
        parts.push(`<meta property="article:tag" content="${escapeHtml(tag)}">`)
      }
    }
  }

  // Twitter
  parts.push(`<meta name="twitter:card" content="summary_large_image">`)
  if (TWITTER_HANDLE) {
    parts.push(`<meta name="twitter:site" content="${TWITTER_HANDLE}">`)
    parts.push(`<meta name="twitter:creator" content="${TWITTER_HANDLE}">`)
  }
  parts.push(`<meta name="twitter:title" content="${escapeHtml(title)}">`)
  parts.push(`<meta name="twitter:description" content="${escapeHtml(description)}">`)
  parts.push(`<meta name="twitter:image" content="${escapeHtml(img)}">`)
  parts.push(`<meta name="twitter:image:alt" content="${escapeHtml(title)}">`)

  // Canonical
  if (canonical) {
    parts.push(`<link rel="canonical" href="${escapeHtml(canonical)}">`)
  }

  // NOTE: hreflang tags are added by each handler directly, not here
  // to avoid duplicate hreflang output

  return parts.join('\n')
}

/**
 * Serialize JSON-LD schema objects into <script> blocks, escaping '<' so a field
 * containing '</script>' or '<!--' cannot break out of the script element
 * (defense for user-controlled fields, e.g. marketplace listing titles). ALL bot
 * handlers MUST render JSON-LD through this — never inline JSON.stringify.
 */
export function renderJsonLd(schemas) {
  return schemas
    .filter(Boolean)
    .map((s) => `<script type="application/ld+json">${JSON.stringify(s).replace(/</g, '\\u003c')}</script>`)
    .join('\n')
}

export function buildSeoResponse(html, { lang = 'en', cacheSeconds = 3600, robots = ROBOTS_INDEX } = {}) {
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Language': lang,
    'Cache-Control': `public, max-age=${cacheSeconds}, s-maxage=${cacheSeconds * 24}`,
    'X-Robots-Tag': robots,
    'Vary': 'User-Agent',
  }

  if (lang) {
    headers['Link'] = `<${SITE_URL}>; rel="home"`
  }

  return new Response(html, { headers })
}
