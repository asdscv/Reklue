// /llms.txt and /llms-full.txt (https://llmstxt.org/), generated from the same catalogues as the
// sitemap — the brain-game catalogue, the vocabulary hubs and the locale policy — so a new game,
// word list or article language shows up without anyone remembering to edit a text file. The old
// static files went stale within days (no brain games, "new articles only in English and Korean").
import { SITE_URL, BRAND_NAME, CONTACT_EMAIL } from './constants.js'
import { localizedUrl } from './helpers.js'
import { GENERATED_LOCALES, INDEXABLE_LOCALES, UI_LOCALES } from '../locale-policy.js'
import { BRAIN_GAME_IDS, BRAIN_HUB_PATH, brainGamePath, brainGameInfo, brainStrings } from './brain-pages.js'
import { brainGuide } from '../../packages/shared/lib/brain-content.ts'
import { GUIDE_PATH } from './handlers/guide.js'
import { APP_STORE_URL, PLAY_STORE_URL } from '../../packages/shared/lib/app-store-links.ts'
import {
  VOCAB_HUBS, VOCAB_INDEX_PATH, LANGUAGE_NATIVE_NAME, vocabHubPath, vocabHubShortTitle, vocabLanguageIndexPath,
} from '../../packages/shared/lib/vocab-hubs.ts'
import { DECK_NATIVE_LANGUAGES } from '../../packages/shared/lib/official-deck-family.ts'

const LANGUAGE_NAMES = {
  en: 'English', ko: 'Korean', zh: 'Simplified Chinese', ja: 'Japanese',
  vi: 'Vietnamese', th: 'Thai', id: 'Indonesian', es: 'Spanish',
}
const names = (codes) => codes.map((c) => `${LANGUAGE_NAMES[c] || c} (${c})`).join(', ')

function textResponse(body) {
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600, s-maxage=86400' },
  })
}

function summary() {
  return `> ${BRAND_NAME} is a learning app for the web, iOS and Android: spaced-repetition (SRS) flashcards, ${BRAIN_GAME_IDS.length} free brain-training games you can play in the browser without signing up, free official vocabulary lists, and AI-assisted card generation and quizzes. Studying your own decks requires a free account; paid plans raise card storage limits.`
}

function brainGameLines({ withRules = false } = {}) {
  return BRAIN_GAME_IDS.map((id) => {
    const info = brainGameInfo(id, 'en')
    const rule = withRules ? brainGuide(id)?.rule : null
    return `- [${info.name}](${SITE_URL}${brainGamePath(id)}): ${info.desc}${rule ? ` Rules: ${rule}` : ''}`
  })
}

function vocabularyLines() {
  return [
    `- [All free English vocabulary lists](${SITE_URL}${VOCAB_INDEX_PATH}): TOEIC, IELTS and TOEFL by target score`,
    ...DECK_NATIVE_LANGUAGES.map((l) => `- [Word lists with ${LANGUAGE_NAMES[l] || l} meanings](${SITE_URL}${vocabLanguageIndexPath(l)}) (${LANGUAGE_NATIVE_NAME[l]})`),
    ...VOCAB_HUBS.map((h) => `- [${vocabHubShortTitle(h)}](${SITE_URL}${vocabHubPath(h)})`),
  ]
}

function insightLines() {
  return INDEXABLE_LOCALES.map((l) => `- [Learning Insights — ${LANGUAGE_NAMES[l]}](${localizedUrl('/insight', l)})`)
}

export function buildLlmsTxt() {
  const brain = brainStrings('en')
  return `# ${BRAND_NAME}

${summary()}

## Product

- Flashcards with spaced repetition: six study modes (SRS, sequential review, random, sequential, by date, cramming) and four recall ratings (Again, Hard, Good, Easy).
- ${brain.title}: ${BRAIN_GAME_IDS.length} puzzle games (memory, attention, speed, reasoning). Free in the browser without an account; difficulty adapts to play. A free account keeps levels and records across devices. ${brain.disclaimer}
- Free official vocabulary lists: each public page shows 50 words with example sentences and opens a 10-word trial study without an account; the full deck is studied with spaced repetition after a free sign-up.
- AI card generation and AI quizzes have a daily free allowance; beyond it, the charge is shown before confirmation.
- Deck sharing: Copy, Subscribe and Snapshot. Public deck previews at /d/{listingId} need no account.
- Interface languages: ${names(UI_LOCALES)}.
- New Learning Insights articles are written in ${names(GENERATED_LOCALES)}.

## Brain games (free, no sign-up)

- [${brain.title} — all games](${SITE_URL}${BRAIN_HUB_PATH})
${brainGameLines().join('\n')}

## Free vocabulary lists

${vocabularyLines().join('\n')}

## Learning Insights

${insightLines().join('\n')}

## More

- [User guide](${SITE_URL}${GUIDE_PATH})
- [Homepage and current plans](${SITE_URL}/landing)
- [Full product context](${SITE_URL}/llms-full.txt)
- [iOS app](${APP_STORE_URL})
- [Android app](${PLAY_STORE_URL})
- [Sitemap index](${SITE_URL}/sitemap.xml)
- [RSS feed](${SITE_URL}/feed.xml)

## Contact

- Support: ${CONTACT_EMAIL}
`
}

export function buildLlmsFullTxt() {
  const brain = brainStrings('en')
  return `# ${BRAND_NAME} — Product Context

${summary()}

## Learning

The six flashcard study modes are:
1. SRS: cards are scheduled for spaced repetition based on learning history and recall ratings.
2. Sequential review: systematic revision of review cards.
3. Random: shuffled practice.
4. Sequential: study in order.
5. By date: time-based sorting.
6. Cramming: focused repetition until mastered.

SRS uses four recall ratings: Again, Hard, Good, and Easy. Intervals vary by card and performance; no fixed review schedule or retention outcome is guaranteed.

## ${brain.title}

${brain.subtitle}. There are ${BRAIN_GAME_IDS.length} games. Anyone can play them in the browser without an account; a free account keeps levels, records and weekly training across devices.

How difficulty works: ${brain.howItWorks}

Sessions: ${brain.dose}

${brain.disclaimer} Game levels describe performance at that game only.

Games and their rules:
${brainGameLines({ withRules: true }).join('\n')}

After a game, players can continue with a free vocabulary list in the same app.

## Free Official Vocabulary Lists

Official decks cover TOEIC, IELTS and TOEFL by target score, general English by level, English conversation, and Japanese (JLPT N5) words. English-word decks carry meanings in ${names(DECK_NATIVE_LANGUAGES)}. Each public page lists 50 words with example sentences and offers a 10-word trial study session without an account; the full deck is studied with spaced repetition after signing up.

${vocabularyLines().join('\n')}

## AI Features

AI card generation can create templates, decks, and cards from a topic. AI quizzes include multiple-choice, short-answer, and written-response questions, with grading and explanations. These are separate from the six flashcard study modes.

AI features provide a daily free allowance. Beyond that allowance, usage draws on prepaid balance. The interface shows the charge before confirmation. The current allowance and charge appear in the product.

## Plans and Limits

Signing up provides access to SRS, the six flashcard study modes, statistics, and deck sharing. The free plan has a card storage limit. Paid plans raise the limit. Prices, limits, and available plans are maintained by the service and may change. Read the current pricing section on the homepage rather than assuming unlimited storage or that every AI operation is free.

## Decks and Sharing

Users organize cards in decks with custom fields, images, and text-to-speech settings. Import and export tools support CSV and JSON. Sharing supports Copy (duplicate), Subscribe (sync updates), and Snapshot (a frozen version). Public deck preview pages at /d/{listingId} show the deck description and sample cards without requiring login. Studying and managing decks require an account.

## Progress

The dashboard includes study activity, streaks, review forecasts, and progress statistics. These describe the user's activity; illustrative examples are not evidence of guaranteed learning outcomes.

## Languages and Learning Insights

The interface supports ${names(UI_LOCALES)}.

New Learning Insights articles are written in ${names(GENERATED_LOCALES)}, each edition written for that language's readers. Pages in ${names(INDEXABLE_LOCALES)} are indexed; older articles in other languages can remain available but are excluded from search indexing. An article's translations depend on which languages actually exist for that article.

Article URL: ${SITE_URL}/insight/{slug} (English) or ${SITE_URL}/insight/{slug}?lang={code}

Insights cover spaced repetition, active recall, learning techniques, language study, exam preparation and brain-game rules. Articles provide educational guidance; verify exam-specific facts against the examination body's current official materials.

${insightLines().join('\n')}

## Public Links

- Homepage and current plans: ${SITE_URL}/landing
- ${brain.title}: ${SITE_URL}${BRAIN_HUB_PATH}
- Vocabulary lists: ${SITE_URL}${VOCAB_INDEX_PATH}
- User guide: ${SITE_URL}${GUIDE_PATH}
- iOS app: ${APP_STORE_URL}
- Android app: ${PLAY_STORE_URL}
- Sitemap: ${SITE_URL}/sitemap.xml
- RSS: ${SITE_URL}/feed.xml
- Atom: ${SITE_URL}/feed.atom
- JSON feed: ${SITE_URL}/feed.json
- Support: ${CONTACT_EMAIL}
`
}

export function handleLlmsTxt() {
  return textResponse(buildLlmsTxt())
}

export function handleLlmsFullTxt() {
  return textResponse(buildLlmsFullTxt())
}
