import { STARTER_ROUND_SIZE } from './starter-decks'

export interface RoundDeck {
  deck_id: string
  deck_name: string
  review_cards: number
  learning_cards: number
  new_cards: number
  last_studied: string | null
}

export function hasReview(deck: RoundDeck) {
  return deck.learning_cards > 0 || deck.review_cards > 0
}

// Only offer decks on the current shelf. Finish due work first, then resume
// the most recent deck. Break ties in the order chosen by the learner.
export function suggestRound(decks: readonly { id: string }[], stats: readonly RoundDeck[]) {
  const byId = new Map(stats.map((row) => [row.deck_id, row]))
  let best: RoundDeck | null = null
  let latest = -Infinity
  for (const { id } of decks) {
    const row = byId.get(id)
    if (!row || (!hasReview(row) && row.new_cards <= 0)) continue
    const studied = Date.parse(row.last_studied ?? '') || 0
    if (!best || (hasReview(row) && !hasReview(best)) ||
        (hasReview(row) === hasReview(best) && studied > latest)) {
      best = row
      latest = studied
    }
  }
  return best
}

export function isQuickRound(config: { mode: string; maxCards?: number; fromGoalId?: string } | null) {
  return config?.mode === 'srs' && config.maxCards === STARTER_ROUND_SIZE && !config.fromGoalId
}
