import { starterLanguage } from '@reklue/shared/lib/starter-decks'
import { fetchStarterPacks } from '@reklue/shared/stores/starter-decks'

/** One localized pack for the game-to-study link. The picker can change either language. */
export async function findTrialDeck(locale: string): Promise<string | null> {
  const groups = await fetchStarterPacks(starterLanguage(locale) ?? 'en')
  return groups[0]?.packs[0]?.id ?? null
}
