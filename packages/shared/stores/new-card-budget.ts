import { getSrsDayStart } from '../lib/srs'
import { supabase } from '../lib/supabase'

// Match the session's 4am day boundary and per-deck count. The dashboard
// only needs a hint, the session always checks again when it actually opens.
export async function remainingNewCards(userId: string, deckId: string, defaultLimit: number) {
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('daily_new_limit')
    .eq('id', userId)
    .single()
  const limit = (profile as { daily_new_limit: number } | null)?.daily_new_limit
  const dailyLimit = typeof limit === 'number' && limit >= 0 ? limit : defaultLimit
  const { count, error } = await supabase
    .from('study_logs')
    .select('*', { count: 'exact', head: true })
    .eq('deck_id', deckId)
    .eq('user_id', userId)
    .eq('study_mode', 'srs')
    .eq('prev_srs_status', 'new')
    .gte('studied_at', getSrsDayStart().toISOString())

  return {
    remaining: Math.max(0, dailyLimit - (count ?? 0)),
    confirmed: !profileError && !!profile && !error && count != null,
  }
}
