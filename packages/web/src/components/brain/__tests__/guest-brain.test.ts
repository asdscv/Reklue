import { beforeEach, describe, expect, it } from 'vitest'
import { emptyProgress, recordRound, serializeProgress, parseProgress, localDayKey } from '@reklue/shared/lib/brain-games'
import { GUEST_BRAIN_KEY, adoptGuestBrain, brainStorageFor, guestBrainStorage, hasGuestBrain } from '../brain-ui'

function played(rounds: number) {
  let p = emptyProgress()
  for (let i = 0; i < rounds; i++) p = recordRound(p, 'schulte', { level: 2, correct: true, points: 10 }, localDayKey())
  return p
}

describe('guest brain record', () => {
  beforeEach(() => localStorage.clear())

  it('guest storage is device-only and separate from any account', () => {
    const g = guestBrainStorage()
    expect(g.deviceOnly).toBe(true)
    expect(g.userId).toBeUndefined()
    expect(g.key).toBe(GUEST_BRAIN_KEY)
  })

  it('moves a guest record into an empty account, then clears the guest copy', () => {
    guestBrainStorage().save(serializeProgress(played(3)))
    expect(hasGuestBrain()).toBe(true)
    expect(adoptGuestBrain('u1')).toBe(true)
    expect(parseProgress(brainStorageFor('u1').load()).totalRounds).toBe(3)
    expect(hasGuestBrain()).toBe(false)
  })

  it('merges with what the account already had on this device', () => {
    brainStorageFor('u1').save(serializeProgress(played(2)))
    guestBrainStorage().save(serializeProgress(played(4)))
    adoptGuestBrain('u1')
    expect(parseProgress(brainStorageFor('u1').load()).totalRounds).toBeGreaterThanOrEqual(4)
  })

  it('does nothing when the guest never played', () => {
    expect(adoptGuestBrain('u1')).toBe(false)
    expect(brainStorageFor('u1').load()).toBeNull()
  })
})
