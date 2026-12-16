import { beforeEach, describe, expect, it, vi } from 'vitest'
import { guestBrain, useBrainStore, configureBrainCloud, flushBrainCloud } from '@reklue/shared/stores/brain-store'
import { brainStorageFor } from '../brain-ui'

describe('guest play', () => {
  beforeEach(() => {
    localStorage.clear()
    useBrainStore.getState().resetForSignOut()
  })

  it('adapts difficulty without a best, a trend, a completed session or a cloud write', async () => {
    const currentUserId = vi.fn()
    configureBrainCloud({ currentUserId, onAuthChange: () => () => {} } as never)
    try {
      const store = useBrainStore.getState()
      store.hydrate(guestBrain)
      store.beginRound('schulte')
      store.record('schulte', { level: 3, correct: true, points: 12 })
      expect(useBrainStore.getState().progress.games.schulte?.level).toBe(3)
      const result = store.finishRun('schulte', 12, undefined, { level: 3, accuracy: 100 })
      expect(result.isNewBest).toBe(false)
      store.completeSession(5, ['schulte'])
      await store.syncNow()
      await flushBrainCloud()
      const { progress, history, meta } = useBrainStore.getState()
      expect(progress.bestRuns).toEqual({})
      expect(progress.totalRounds).toBe(0)
      expect(progress.sessions.minutes).toBe(0)
      expect(history).toEqual(store.history)
      expect(meta.ach).toBe(store.meta.ach)
      expect(currentUserId).not.toHaveBeenCalled()
      expect(localStorage.length).toBe(0)
    } finally {
      configureBrainCloud(null)
    }
  })

  it('isolates guest memory from account progress on a shared device', () => {
    const store = useBrainStore.getState()
    store.hydrate(brainStorageFor('member'))
    store.record('schulte', { level: 4, correct: true, points: 10 })
    store.hydrate(guestBrain)
    expect(useBrainStore.getState().progress.games.schulte).toBeUndefined()
    store.record('schulte', { level: 8, correct: true, points: 20 })
    store.hydrate(brainStorageFor('member'))
    expect(useBrainStore.getState().progress.games.schulte?.level).toBe(4)
  })
})
