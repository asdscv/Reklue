import type { BrainGameId } from './types'

/**
 * How many games the brain hub offers — for marketing copy (landing pricing, feature lists).
 * A plain number on purpose: importing the catalog for its length pulls every game engine into the
 * landing bundle (≈400 KB of source). brain-game-count.test.ts keeps it equal to BRAIN_GAMES.length.
 */
export const BRAIN_GAME_COUNT = 13

// A short, language-independent demo for guests. The full game list stays one tap away.
export const GUEST_FIRST_GAME = 'schulte' satisfies BrainGameId
