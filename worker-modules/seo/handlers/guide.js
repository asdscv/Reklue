// /guide for crawlers — the app's user guide, rendered from the same `guide` locale files the page
// uses. It was public for people but answered bots with 404 + noindex.
import { SITE_URL, BRAND_NAME, DEFAULT_OG_IMAGE, ROBOTS_INDEX, ROBOTS_NOINDEX, INDEXABLE_LOCALES, pageChrome } from '../constants.js'
import { escapeHtml, buildHreflangTags, localizedUrl, buildPublisherJsonLd } from '../helpers.js'
import { isUiLocale, isIndexable } from '../../locale-policy.js'
import { buildBreadcrumbJsonLd, buildOrganizationJsonLd } from '../json-ld.js'
import { buildHtmlDocument, buildMetaTags, buildSeoResponse, renderJsonLd } from '../html-builder.js'
import { brainStrings } from '../brain-pages.js'
import guide_en from '../../../packages/web/public/locales/en/guide.json'
import guide_ko from '../../../packages/web/public/locales/ko/guide.json'
import guide_ja from '../../../packages/web/public/locales/ja/guide.json'
import guide_vi from '../../../packages/web/public/locales/vi/guide.json'

const GUIDE = { en: guide_en, ko: guide_ko, ja: guide_ja, vi: guide_vi }
export const GUIDE_PATH = '/guide'

// Section text is shown as written — «{{필드이름}}» in the templates section is real template syntax.
const clean = (text) => String(text || '').trim()

export function guideSections(lang) {
  const guide = GUIDE[lang] || GUIDE.en
  return Object.entries(guide.sections || {}).map(([id, section]) => ({
    id,
    title: clean(section.title),
    items: Object.values(section.items || {}).map((it) => ({ title: clean(it.title), body: clean(it.body) })).filter((it) => it.title && it.body),
  })).filter((s) => s.title && s.items.length)
}

export async function handleGuideBot(url) {
  const rawLang = url.searchParams.get('lang')
  const lang = isUiLocale(rawLang) ? rawLang : 'en'
  const contentLang = GUIDE[lang] && INDEXABLE_LOCALES.includes(lang) ? lang : 'en'
  const robots = isIndexable(lang) && contentLang === lang ? ROBOTS_INDEX : ROBOTS_NOINDEX
  const guide = GUIDE[contentLang]
  const chrome = pageChrome(contentLang)
  const sections = guideSections(contentLang)
  const canonicalUrl = localizedUrl(GUIDE_PATH, contentLang)
  const heading = clean(guide.title)
  const subtitle = clean(guide.subtitle)
  const title = `${heading} — ${subtitle}`
  const rawDesc = `${subtitle}: ${sections.map((s) => s.title).join(', ')}.`
  const description = rawDesc.length > 155 ? `${rawDesc.slice(0, 152).trimEnd()}...` : rawDesc

  const metaTags = buildMetaTags({
    title: `${title} | ${BRAND_NAME}`,
    description,
    ogType: 'article',
    ogUrl: canonicalUrl,
    ogImage: DEFAULT_OG_IMAGE,
    locale: contentLang,
    canonical: canonicalUrl,
    keywords: sections.map((s) => s.title).join(', '),
  })
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'TechArticle',
      headline: heading,
      description,
      inLanguage: contentLang,
      url: canonicalUrl,
      about: { '@type': 'SoftwareApplication', name: BRAND_NAME, applicationCategory: 'EducationalApplication', operatingSystem: 'Web, iOS, Android' },
      publisher: buildPublisherJsonLd(),
      mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
    },
    buildBreadcrumbJsonLd([{ name: BRAND_NAME, url: SITE_URL }, { name: heading, url: canonicalUrl }]),
    buildOrganizationJsonLd(),
  ]
  const head = `${metaTags}
${buildHreflangTags(GUIDE_PATH, true)}
${renderJsonLd(jsonLd)}`
  const toc = sections.map((s) => `<li><a href="#guide-${escapeHtml(s.id)}">${escapeHtml(s.title)}</a></li>`).join('\n')
  const content = sections.map((s) => `<section id="guide-${escapeHtml(s.id)}">
<h2>${escapeHtml(s.title)}</h2>
${s.items.map((it) => `<h3>${escapeHtml(it.title)}</h3>\n<p>${escapeHtml(it.body)}</p>`).join('\n')}
</section>`).join('\n')
  const body = `<nav aria-label="breadcrumb"><ol><li><a href="${SITE_URL}">${BRAND_NAME}</a></li><li>${escapeHtml(heading)}</li></ol></nav>
<main>
<article>
<h1>${escapeHtml(heading)}</h1>
<p>${escapeHtml(subtitle)}</p>
<nav aria-label="${escapeHtml(clean(guide.tableOfContents))}"><ol>
${toc}
</ol></nav>
${content}
</article>
<p><a href="${escapeHtml(localizedUrl('/brain', contentLang))}">${escapeHtml(brainStrings(contentLang).title)}</a> · <a href="${SITE_URL}/vocabulary">${escapeHtml(chrome.vocabulary)}</a> · <a href="${escapeHtml(localizedUrl('/insight', contentLang))}">${escapeHtml(chrome.insights)}</a></p>
</main>
<footer><p>&copy; ${new Date().getFullYear()} ${BRAND_NAME}. ${escapeHtml(chrome.tagline)}</p></footer>`
  const html = buildHtmlDocument({ lang: contentLang, head, body, robots })
  return buildSeoResponse(html, { lang: contentLang, cacheSeconds: 3600, robots })
}
