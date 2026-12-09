import { supabase } from './supabase'

/**
 * The official deck a guest is sent to when a brain-game card says «learn a few words now»: the
 * most-taken official deck for the viewer's language (English when none is published for it).
 * The deck's public page then opens its in-browser trial study (`?study=1`) — no account needed.
 */
const CACHE_KEY = 'reklue-trial-deck'

export function trialDeckPath(listingId: string): string {
  return `/d/${listingId}?study=1`
}

async function mostTaken(nativeLanguage: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('marketplace_listings')
    .select('id')
    .eq('is_active', true)
    .eq('owner_is_official', true)
    .eq('native_language', nativeLanguage)
    .order('acquire_count', { ascending: false })
    .limit(1)
  if (error || !data?.length) return null
  return (data[0] as { id: string }).id
}

export async function findTrialDeck(uiLanguage: string): Promise<string | null> {
  const lang = (uiLanguage || 'en').slice(0, 2)
  try {
    const cached = sessionStorage.getItem(`${CACHE_KEY}:${lang}`)
    if (cached) return cached
  } catch {
    // Blocked storage: look it up each time.
  }
  const id = (await mostTaken(lang)) ?? (lang === 'en' ? null : await mostTaken('en'))
  if (id) {
    try {
      sessionStorage.setItem(`${CACHE_KEY}:${lang}`, id)
    } catch {
      // Same as above.
    }
  }
  return id
}
