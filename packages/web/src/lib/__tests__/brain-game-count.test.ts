import { describe, expect, it } from 'vitest'
import { BRAIN_GAMES } from '@reklue/shared/lib/brain-games/catalog'
import { BRAIN_GAME_COUNT } from '@reklue/shared/lib/brain-games/game-count'

describe('BRAIN_GAME_COUNT', () => {
  it('matches the catalog — update game-count.ts when a game is added or retired', () => {
    expect(BRAIN_GAME_COUNT).toBe(BRAIN_GAMES.length)
  })
})
