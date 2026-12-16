import type { MarketplaceListing } from '../types/database'
import { localizedOfficialTitle, readDeckFacts, SUPPORTED_LANGS, taughtLanguage, type LangCode } from './deck-audience'

/**
 * Which decks a brand-new account should be handed — the ranking half, with no I/O.
 *
 * A new account owns nothing, so onboarding used to make it build a deck, pick a
 * template and type cards before it could study anything. These functions decide
 * what to offer instead. Fetching lives in `stores/starter-decks` — this layer is
 * the pure domain and may not reach for the data adapter (tools/check-arch.ts).
 */

// The stored `learning_language` is the same value on all 649 official rows and
// discriminates nothing — it answers for one audience only. The deck's language pair
// is what matters: a Korean speaker must not be handed the Spanish→English deck, and
// an English speaker must not be told these decks teach English to them.
const LEVEL_RANK: Record<string, number> = { beginner: 0, intermediate: 1, advanced: 2 }

// Beginner decks are the BIG ones here (~300 cards vs ~100 for advanced), so
// ordering by card_count alone would surface advanced decks first. Level leads;
// size only breaks ties inside a level.
type RankableDeck = Pick<MarketplaceListing, 'study_level' | 'card_count' | 'title'>

export function easiestFirst(a: RankableDeck, b: RankableDeck): number {
  const ra = LEVEL_RANK[a.study_level ?? ''] ?? 99
  const rb = LEVEL_RANK[b.study_level ?? ''] ?? 99
  if (ra !== rb) return ra - rb
  if (a.card_count !== b.card_count) return a.card_count - b.card_count
  return a.title.localeCompare(b.title)
}

export function normalizeLang(locale: string): string {
  const code = (locale.trim() || 'en').split(/[-_]/)[0].toLowerCase()
  return code === 'in' ? 'id' : code
}

/**
 * Official decks ship as bidirectional pairs — the same 301 cards as en→ko and again
 * as ko→en — and both rows carry the same category, level and card_count. Left alone,
 * two of the three starter slots go to one deck shown twice.
 *
 * Keeping only the rows whose `target:` tag is the viewer's own language drops exactly
 * one side of every pair, and never merges two genuinely different decks the way a
 * grouping key would (TOEIC 900 and TOEIC 990 share category, level and card_count,
 * and 229 of the 649 listings carry no batch tag to separate them).
 *
 * It also picks the direction a beginner should start on: prompt in English, answer in
 * the language they already have.
 */
export function preferRecognitionDirection(
  listings: MarketplaceListing[],
  lang: string,
): MarketplaceListing[] {
  const recognition = listings.filter((l) => l.tags?.includes(`target:${lang}`))
  // Some decks exist in one direction only — never trade a populated list for an empty one.
  return recognition.length > 0 ? recognition : listings
}

/**
 * Which languages these decks would teach this viewer.
 *
 * One, for everyone the catalog was built for: a Korean speaker's decks all teach
 * English. Seven, for an English speaker, because every deck is an en<->X pair and X
 * varies. That difference decides whether a first screen can choose for them.
 */
export function taughtLanguages(listings: MarketplaceListing[], lang: string): string[] {
  const seen = new Set<string>()
  for (const l of listings) {
    const taught = taughtLanguage(readDeckFacts(l.tags), lang)
    if (taught) seen.add(taught)
  }
  return [...seen].sort()
}

/** Nobody should be scrolling a first screen; the catalog covers seven languages. */
const MAX_LANGUAGE_CHOICES = 8

/**
 * One side of each pair, easiest first.
 *
 * With one taught language — every audience the catalog was built for — this is the
 * easiest `limit` decks, and `limit` means what it says.
 *
 * With several, the list becomes a language menu: one deck per language, and **every**
 * language, not the first `limit` of them. Capping at three showed an English speaker
 * Indonesian, Vietnamese and Spanish, and silently hid Korean and Japanese — the two
 * the catalog covers best — behind a sort order they cannot see or change. A menu that
 * omits most of the menu is worse than a long one.
 */
export function pickStarters(
  listings: MarketplaceListing[],
  lang: string,
  limit: number,
): MarketplaceListing[] {
  const pool = preferRecognitionDirection(listings, lang).sort(easiestFirst)
  if (taughtLanguages(pool, lang).length <= 1) return pool.slice(0, limit)

  const cap = Math.min(Math.max(limit, taughtLanguages(pool, lang).length), MAX_LANGUAGE_CHOICES)
  const firstOfEach: MarketplaceListing[] = []
  const taken = new Set<string>()
  for (const l of pool) {
    const taught = taughtLanguage(readDeckFacts(l.tags), lang)
    if (!taught || taken.has(taught)) continue
    taken.add(taught)
    firstOfEach.push(l)
    if (firstOfEach.length === cap) break
  }
  // Fewer languages than slots: top up from the ranked pool rather than under-fill.
  for (const l of pool) {
    if (firstOfEach.length === cap) break
    if (!firstOfEach.includes(l)) firstOfEach.push(l)
  }
  return firstOfEach
}


export const STARTER_ROUND_SIZE = 10

// Decorative cover on the guest picker, in the language on the front of the cards.
export const PACK_LETTER: Record<LangCode, string> = {
  en: 'Aa', ko: '한', ja: 'あ', zh: '字', es: 'Ñ', vi: 'Ă', th: 'ก', id: 'Aa',
}

export const LANGUAGE_NAMES: Record<LangCode, string> = {
  en: 'English',
  ko: '한국어',
  ja: '日本語',
  zh: '中文',
  es: 'Español',
  vi: 'Tiếng Việt',
  th: 'ภาษาไทย',
  id: 'Bahasa Indonesia',
}

const ENGLISH_LANGUAGE_NAMES: Record<LangCode, string> = {
  en: 'English', ko: 'Korean', ja: 'Japanese', zh: 'Chinese',
  es: 'Spanish', vi: 'Vietnamese', th: 'Thai', id: 'Indonesian',
}

export function starterLanguageLabel(language: LangCode, locale: string): string {
  if (language !== 'en' && starterLanguage(locale) === 'en') {
    return ENGLISH_LANGUAGE_NAMES[language] + ' · ' + LANGUAGE_NAMES[language]
  }
  return LANGUAGE_NAMES[language]
}

export type StarterPack = Pick<MarketplaceListing, 'id' | 'title' | 'description' | 'tags' | 'card_count' | 'study_level'>

export function starterPackTitle(pack: StarterPack, language: LangCode) {
  return localizedOfficialTitle(readDeckFacts(pack.tags), language) ?? pack.title
}

export interface StarterLanguages {
  explanation: LangCode
  learning: LangCode
}

export interface StarterLanguageGroup {
  language: LangCode
  packs: StarterPack[]
}

export function starterLanguage(locale: string | null | undefined): LangCode | null {
  if (!locale?.trim()) return null
  const code = normalizeLang(locale)
  return SUPPORTED_LANGS.find((lang) => lang === code) ?? null
}

/** The prompt teaches one language; the answer explains it in the other. */
export function starterPackLanguages(pack: StarterPack): StarterLanguages | null {
  const facts = readDeckFacts(pack.tags)
  const explanation = starterLanguage(facts.target)
  const learning = starterLanguage(facts.source)
  return explanation && learning && explanation !== learning ? { explanation, learning } : null
}

export function groupStarterPacks(
  packs: readonly StarterPack[],
  explanation: LangCode,
): StarterLanguageGroup[] {
  const groups = new Map<LangCode, StarterPack[]>()
  for (const pack of packs) {
    const pair = starterPackLanguages(pack)
    if (!pair || pair.explanation !== explanation || pack.card_count < 3) continue
    const existing = groups.get(pair.learning)
    if (existing) existing.push(pack)
    else groups.set(pair.learning, [pack])
  }

  // English readers see Korean first and can pick any supported language. The other
  // audiences see English first, followed by any other packs addressed to them.
  const preferred = explanation === 'en' ? 'ko' : 'en'
  const order = [preferred, ...SUPPORTED_LANGS.filter((lang) => lang !== preferred)] as LangCode[]
  return order.flatMap((language) => {
    const matches = groups.get(language)
    if (!matches) return []
    matches.sort(easiestFirst)
    const curated = matches.find((pack) => pack.tags.includes('starter_pack'))
    const everyday = matches.find((pack) => readDeckFacts(pack.tags).category === 'conversation')
    const exam = matches.find((pack) => ['toeic', 'jlpt', 'ielts', 'toefl'].includes(readDeckFacts(pack.tags).category ?? ''))
    const ranked = [curated, matches[0], everyday, exam, ...matches]
    return [{ language, packs: [...new Set(ranked.flatMap((pack) => pack ? [pack] : []))].slice(0, 3) }]
  })
}
