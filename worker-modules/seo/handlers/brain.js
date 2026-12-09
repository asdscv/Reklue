// /brain and /brain/play/:gameId for crawlers. These pages used to answer bots with 404 + noindex
// while the landing page and every game-guide article linked to them, and AI bots were kept out by
// robots.txt. Each game now has its own indexable page: what it is, how to play, the rule cards it
// unlocks, an FAQ, related games, guide articles, and a hand-off to free word lists.
import { SITE_URL, BRAND_NAME, DEFAULT_OG_IMAGE, ROBOTS_INDEX, ROBOTS_NOINDEX, pageChrome } from '../constants.js'
import { escapeHtml, buildHreflangTags, localizedUrl, getSupabaseRestUrl, getSupabaseAnonKey } from '../helpers.js'
import { isUiLocale, isIndexable } from '../../locale-policy.js'
import {
  buildBreadcrumbJsonLd, buildOrganizationJsonLd, buildFAQJsonLd, buildHowToJsonLd,
  buildBrainGameJsonLd, buildBrainGameListJsonLd,
} from '../json-ld.js'
import { buildHtmlDocument, buildMetaTags, buildSeoResponse, renderJsonLd } from '../html-builder.js'
import {
  BRAIN_HUB_PATH, BRAIN_GAME_IDS, brainGamePath, isBrainGameId, brainContentLang, brainPageCopy,
  brainGameInfo, brainStrings, relatedBrainGames, brainGamesBySkill,
} from '../brain-pages.js'
import { brainContentTags } from '../../../packages/shared/lib/brain-content.ts'
import {
  VOCAB_HUBS, VOCAB_INDEX_PATH, VOCAB_EN_INDEX, VOCAB_LANGUAGE_INDEX,
  isDeckLanguage, vocabHubPath, vocabHubShortTitle, vocabLanguageIndexPath,
} from '../../../packages/shared/lib/vocab-hubs.ts'

export async function handleBrainBot(gameId, url, env) {
  const rawLang = url.searchParams.get('lang')
  const lang = isUiLocale(rawLang) ? rawLang : 'en'
  if (gameId && !isBrainGameId(gameId)) return null
  return gameId ? renderGame(gameId, lang, env) : renderHub(lang, env)
}

function pageSetup(lang, path) {
  const contentLang = brainContentLang(lang)
  // A minor UI locale gets the English page: indexable only as the English edition.
  const robots = isIndexable(lang) && contentLang === lang ? ROBOTS_INDEX : ROBOTS_NOINDEX
  return { contentLang, robots, canonicalUrl: localizedUrl(path, contentLang) }
}

function respond({ lang, robots, title, description, canonicalUrl, path, jsonLd, body }) {
  const metaTags = buildMetaTags({
    title: `${title} | ${BRAND_NAME}`,
    description,
    ogType: 'website',
    ogUrl: canonicalUrl,
    ogImage: DEFAULT_OG_IMAGE,
    locale: lang,
    canonical: canonicalUrl,
    keywords: title,
  })
  const head = `${metaTags}
${buildHreflangTags(path, true)}
${renderJsonLd([...jsonLd, buildOrganizationJsonLd()])}`
  const html = buildHtmlDocument({ lang, head, body, robots })
  return buildSeoResponse(html, { lang, cacheSeconds: 3600, robots })
}

function faqHtml(heading, items) {
  return `<section>
<h2>${escapeHtml(heading)}</h2>
${items.map((f) => `<details><summary>${escapeHtml(f.q)}</summary><p>${escapeHtml(f.a)}</p></details>`).join('\n')}
</section>`
}

/** «게임 다음엔 단어 학습» — the bridge from a game to the word lists. */
function learnSection(copy, lang) {
  const links = []
  if (isDeckLanguage(lang)) {
    links.push({ href: `${SITE_URL}${vocabLanguageIndexPath(lang)}`, label: VOCAB_LANGUAGE_INDEX[lang].heading })
  }
  links.push({ href: `${SITE_URL}${VOCAB_INDEX_PATH}`, label: VOCAB_EN_INDEX.heading })
  for (const category of ['toeic', 'ielts', 'toefl']) {
    const hub = VOCAB_HUBS.find((h) => h.category === category)
    if (hub) links.push({ href: `${SITE_URL}${vocabHubPath(hub)}`, label: vocabHubShortTitle(hub) })
  }
  return `<section id="learn-next">
<h2>${escapeHtml(copy.learnHeading)}</h2>
<p>${escapeHtml(copy.learnBody)}</p>
<ul>
${links.map((l) => `<li><a href="${escapeHtml(l.href)}">${escapeHtml(l.label)}</a></li>`).join('\n')}
</ul>
<p><a href="${escapeHtml(links[0].href)}">${escapeHtml(copy.learnCta)}</a></p>
</section>`
}

/** Published guide articles for a game (or for brain training in general); [] when unknown. */
async function guideArticles(env, tag, lang) {
  const anonKey = getSupabaseAnonKey(env || {})
  if (!anonKey) return []
  try {
    const res = await fetch(
      `${getSupabaseRestUrl(env)}/contents?is_published=eq.true&tags=cs.${encodeURIComponent(`{${tag}}`)}`
        + '&select=slug,title,locale&order=published_at.desc&limit=12',
      { headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` }, signal: AbortSignal.timeout(2500) },
    )
    if (!res.ok) return []
    const rows = await res.json()
    if (!Array.isArray(rows)) return []
    const own = rows.filter((r) => r.locale === lang)
    return (own.length ? own : rows.filter((r) => r.locale === 'en')).slice(0, 4)
  } catch {
    return []
  }
}

function articlesSection(copy, articles) {
  if (!articles.length) return ''
  return `<section>
<h2>${escapeHtml(copy.articles)}</h2>
<ul>
${articles.map((a) => `<li><a href="${escapeHtml(localizedUrl(`/insight/${a.slug}`, a.locale))}">${escapeHtml(a.title)}</a></li>`).join('\n')}
</ul>
</section>`
}

function gameLink(id, lang) {
  const info = brainGameInfo(id, lang)
  return `<li><a href="${escapeHtml(localizedUrl(brainGamePath(id), lang))}">${escapeHtml(info.name)}</a> — ${escapeHtml(info.desc)}</li>`
}

export function brainGameFaq(id, lang) {
  const copy = brainPageCopy(lang)
  const s = brainStrings(lang)
  const info = brainGameInfo(id, lang)
  return [
    { q: copy.qFree(info.name), a: copy.aFree(info.name) },
    { q: copy.qKind(info.name), a: copy.aKind(info.desc, info.skillLabel) },
    { q: copy.qLevel, a: s.howItWorks },
    { q: copy.qLearn, a: copy.aLearn },
    { q: copy.qMedical, a: s.disclaimer },
  ]
}

async function renderGame(id, lang, env) {
  const path = brainGamePath(id)
  const { contentLang, robots, canonicalUrl } = pageSetup(lang, path)
  const copy = brainPageCopy(contentLang)
  const s = brainStrings(contentLang)
  const chrome = pageChrome(contentLang)
  const info = brainGameInfo(id, contentLang)
  const title = copy.gameTitle(info.name)
  const description = copy.gameDesc(info.name, info.desc)
  const hubUrl = localizedUrl(BRAIN_HUB_PATH, contentLang)
  const steps = [
    { name: s.howTo, text: s.firstPlacement },
    { name: info.name, text: info.desc },
    { name: s.skills[info.skill], text: s.howItWorks },
  ]
  const faq = brainGameFaq(id, contentLang)
  const articles = await guideArticles(env, brainContentTags(id)[1], contentLang)

  const body = `<nav aria-label="breadcrumb"><ol><li><a href="${SITE_URL}">${BRAND_NAME}</a></li><li><a href="${escapeHtml(hubUrl)}">${escapeHtml(s.title)}</a></li><li>${escapeHtml(info.name)}</li></ol></nav>
<main>
<header>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(description)}</p>
<p><a href="${escapeHtml(canonicalUrl)}" data-cta="play-free">${escapeHtml(copy.playFree)}</a></p>
</header>

<section>
<h2>${escapeHtml(s.howTo)}</h2>
<ol>
${steps.map((st) => `<li><strong>${escapeHtml(st.name)}</strong>: ${escapeHtml(st.text)}</li>`).join('\n')}
</ol>
<p>${escapeHtml(s.practiceNote)}</p>
</section>
${info.mechanics.length ? `
<section>
<h2>${escapeHtml(copy.unlocks)}</h2>
<ul>
${info.mechanics.map((m) => `<li><strong>${escapeHtml(m.title)}</strong> — ${escapeHtml(m.body)}</li>`).join('\n')}
</ul>
</section>` : ''}

${faqHtml(copy.faqHeading, faq)}

<section>
<h2>${escapeHtml(copy.related)}</h2>
<ul>
${relatedBrainGames(id).map((rid) => gameLink(rid, contentLang)).join('\n')}
</ul>
<p><a href="${escapeHtml(hubUrl)}">${escapeHtml(s.title)}</a></p>
</section>
${articlesSection(copy, articles)}
${learnSection(copy, contentLang)}

<p><small>${escapeHtml(s.disclaimer)}</small></p>
</main>
<footer><p>&copy; ${new Date().getFullYear()} ${BRAND_NAME}. ${escapeHtml(chrome.tagline)}</p></footer>`

  return respond({
    lang: contentLang, robots, title, description, canonicalUrl, path, body,
    jsonLd: [
      buildBrainGameJsonLd({ name: info.name, description, url: canonicalUrl, lang: contentLang }),
      buildHowToJsonLd(`${s.howTo}: ${info.name}`, steps, 'PT2M'),
      buildFAQJsonLd(faq),
      buildBreadcrumbJsonLd([
        { name: BRAND_NAME, url: SITE_URL },
        { name: s.title, url: hubUrl },
        { name: info.name, url: canonicalUrl },
      ]),
    ],
  })
}

async function renderHub(lang, env) {
  const path = BRAIN_HUB_PATH
  const { contentLang, robots, canonicalUrl } = pageSetup(lang, path)
  const copy = brainPageCopy(contentLang)
  const s = brainStrings(contentLang)
  const chrome = pageChrome(contentLang)
  const n = BRAIN_GAME_IDS.length
  const title = copy.hubTitle(n)
  const description = copy.hubDesc(n)
  const names = BRAIN_GAME_IDS.map((id) => brainGameInfo(id, contentLang).name)
  const faq = [
    { q: copy.hubQFree, a: copy.hubAFree(n) },
    { q: copy.hubQWhich, a: copy.list(names) },
    { q: copy.hubQSession, a: s.dose },
    { q: copy.qLevel, a: s.howItWorks },
    { q: copy.qMedical, a: s.disclaimer },
  ]
  const groups = Object.entries(brainGamesBySkill()).map(([skill, ids]) => `<h3>${escapeHtml(s.skills[skill])}</h3>
<ul>
${ids.map((id) => gameLink(id, contentLang)).join('\n')}
</ul>`).join('\n')
  const articles = await guideArticles(env, 'brain-training', contentLang)

  const body = `<nav aria-label="breadcrumb"><ol><li><a href="${SITE_URL}">${BRAND_NAME}</a></li><li>${escapeHtml(s.title)}</li></ol></nav>
<main>
<header>
<h1>${escapeHtml(title)}</h1>
<p>${escapeHtml(description)}</p>
<p>${escapeHtml(s.subtitle)}</p>
<p><a href="${escapeHtml(canonicalUrl)}" data-cta="play-free">${escapeHtml(copy.playFree)}</a></p>
</header>

<section>
<h2>${escapeHtml(s.title)}</h2>
${groups}
</section>

${faqHtml(copy.faqHeading, faq)}
${articlesSection(copy, articles)}
${learnSection(copy, contentLang)}

<p><small>${escapeHtml(s.disclaimer)}</small></p>
</main>
<footer><p>&copy; ${new Date().getFullYear()} ${BRAND_NAME}. ${escapeHtml(chrome.tagline)}</p></footer>`

  return respond({
    lang: contentLang, robots, title, description, canonicalUrl, path, body,
    jsonLd: [
      buildBrainGameListJsonLd(BRAIN_GAME_IDS.map((id, i) => ({ name: names[i], url: localizedUrl(brainGamePath(id), contentLang) }))),
      buildFAQJsonLd(faq),
      buildBreadcrumbJsonLd([{ name: BRAND_NAME, url: SITE_URL }, { name: s.title, url: canonicalUrl }]),
    ],
  })
}
