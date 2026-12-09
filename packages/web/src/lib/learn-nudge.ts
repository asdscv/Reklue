/**
 * After a brain-game round, now and then, a card that turns the warmed-up attention into a few
 * minutes of word study — and, for a guest, a reminder that the record lives only in this browser.
 *
 * Random on purpose (a card every round would be a wall), but bounded so it never nags:
 *   • never after the first round of a visit — let people play first;
 *   • at most one card per COOLDOWN and MAX_PER_DAY a day;
 *   • the guest «keep your record» card at most once a day, from the third round on;
 *   • otherwise a learn card with probability LEARN_CHANCE.
 * A finished Today's Training session is a natural stopping point, so it skips the first-round
 * rule and gets a higher chance.
 */
export type NudgeKind = 'learn' | 'save'

export interface NudgeState {
  lastShownAt: number | null
  day: string | null
  shownToday: number
  saveShownDay: string | null
}

export const NUDGE_COOLDOWN_MS = 8 * 60_000
export const NUDGE_MAX_PER_DAY = 3
export const LEARN_CHANCE = 0.4
export const SESSION_END_LEARN_CHANCE = 0.75
export const SAVE_FROM_ROUND = 3

export interface NudgeInput {
  guest: boolean
  /** Rounds finished in this page visit, including the one just finished. */
  roundsThisVisit: number
  /** Rounds this browser's record holds in all (guest record for a guest). */
  totalRounds: number
  /** A Today's Training session just ended (rather than one free-practice round). */
  sessionEnd?: boolean
  state: NudgeState
  now: number
  day: string
  random: number
}

export function pickNudge(input: NudgeInput): NudgeKind | null {
  const { guest, roundsThisVisit, totalRounds, sessionEnd, state, now, day, random } = input
  if (!sessionEnd && roundsThisVisit < 2) return null
  const shownToday = state.day === day ? state.shownToday : 0
  if (shownToday >= NUDGE_MAX_PER_DAY) return null
  if (state.lastShownAt !== null && now - state.lastShownAt < NUDGE_COOLDOWN_MS) return null
  if (guest && totalRounds >= SAVE_FROM_ROUND && state.saveShownDay !== day) return 'save'
  return random < (sessionEnd ? SESSION_END_LEARN_CHANCE : LEARN_CHANCE) ? 'learn' : null
}

export function recordNudge(state: NudgeState, kind: NudgeKind, now: number, day: string): NudgeState {
  return {
    lastShownAt: now,
    day,
    shownToday: (state.day === day ? state.shownToday : 0) + 1,
    saveShownDay: kind === 'save' ? day : state.saveShownDay,
  }
}

const KEY = 'reklue-learn-nudge'
const EMPTY: NudgeState = { lastShownAt: null, day: null, shownToday: 0, saveShownDay: null }

export function loadNudgeState(): NudgeState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return EMPTY
    const v = JSON.parse(raw) as Partial<NudgeState>
    return {
      lastShownAt: typeof v.lastShownAt === 'number' ? v.lastShownAt : null,
      day: typeof v.day === 'string' ? v.day : null,
      shownToday: typeof v.shownToday === 'number' ? v.shownToday : 0,
      saveShownDay: typeof v.saveShownDay === 'string' ? v.saveShownDay : null,
    }
  } catch {
    return EMPTY
  }
}

export function saveNudgeState(state: NudgeState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    // Blocked storage: the card may come back sooner, never more than once a round.
  }
}

/** Rounds finished in this page visit — module state, so it resets on reload, not on navigation. */
let roundsThisVisit = 0
export function countRound(): number {
  roundsThisVisit += 1
  return roundsThisVisit
}
export function resetVisitRoundsForTest(): void {
  roundsThisVisit = 0
}
