import { describe, expect, it } from 'vitest'
import { NUDGE_COOLDOWN_MS, NUDGE_MAX_PER_DAY, pickNudge, recordNudge, type NudgeState } from '../learn-nudge'

const empty: NudgeState = { lastShownAt: null, day: null, shownToday: 0, saveShownDay: null }
const base = { guest: false, roundsThisVisit: 2, totalRounds: 5, state: empty, now: 1_000_000_000, day: '2026-12-09', random: 0 }

describe('pickNudge', () => {
  it('never interrupts the first round of a visit', () => {
    expect(pickNudge({ ...base, roundsThisVisit: 1 })).toBeNull()
  })
  it('shows a learn card by chance, not every round', () => {
    expect(pickNudge({ ...base, random: 0.1 })).toBe('learn')
    expect(pickNudge({ ...base, random: 0.9 })).toBeNull()
  })
  it('a finished training session may show one even as the first round, and more likely', () => {
    expect(pickNudge({ ...base, roundsThisVisit: 1, sessionEnd: true, random: 0.6 })).toBe('learn')
  })
  it('keeps a cooldown and a daily cap', () => {
    const shown = recordNudge(empty, 'learn', base.now, base.day)
    expect(pickNudge({ ...base, state: shown, now: base.now + NUDGE_COOLDOWN_MS - 1 })).toBeNull()
    expect(pickNudge({ ...base, state: shown, now: base.now + NUDGE_COOLDOWN_MS + 1 })).toBe('learn')
    const capped = { ...shown, shownToday: NUDGE_MAX_PER_DAY }
    expect(pickNudge({ ...base, state: capped, now: base.now + 10 * NUDGE_COOLDOWN_MS })).toBeNull()
    // A new day resets the cap.
    expect(pickNudge({ ...base, state: capped, day: '2026-12-10', now: base.now + 10 * NUDGE_COOLDOWN_MS })).toBe('learn')
  })
  it('asks a guest to keep their record once a day, from the third round', () => {
    expect(pickNudge({ ...base, guest: true, totalRounds: 2, random: 0.9 })).toBeNull()
    expect(pickNudge({ ...base, guest: true, totalRounds: 3, random: 0.9 })).toBe('save')
    const saved = recordNudge(empty, 'save', base.now, base.day)
    expect(saved.saveShownDay).toBe(base.day)
    expect(pickNudge({ ...base, guest: true, totalRounds: 9, state: saved, now: base.now + NUDGE_COOLDOWN_MS + 1, random: 0.1 })).toBe('learn')
  })
  it('members never get the save card', () => {
    expect(pickNudge({ ...base, guest: false, totalRounds: 50, random: 0.9 })).toBeNull()
  })
})
