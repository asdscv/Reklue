import { useEffect, useState } from 'react'
import { hasReview, suggestRound, type RoundDeck } from '../lib/quick-round'
import { STARTER_ROUND_SIZE } from '../lib/starter-decks'
import { remainingNewCards } from './new-card-budget'

export function useQuickRound(userId: string | undefined, decks: readonly { id: string }[], stats: readonly RoundDeck[]) {
  const deck = suggestRound(decks, stats)
  const [available, setAvailable] = useState<{ userId: string; deck: RoundDeck } | null>(null)
  useEffect(() => {
    if (!userId || !deck || hasReview(deck)) return
    let active = true
    remainingNewCards(userId, deck.deck_id, STARTER_ROUND_SIZE).then(({ confirmed, remaining }) => {
      if (active && confirmed && remaining > 0) setAvailable({ userId, deck })
    }).catch(() => { /* Normal setup is still available when eligibility is unknown. */ })
    return () => { active = false }
  }, [userId, deck])

  if (!userId || !deck) return null
  if (hasReview(deck)) return deck
  return available?.userId === userId && available.deck === deck ? deck : null
}
