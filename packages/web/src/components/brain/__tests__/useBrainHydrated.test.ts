import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'
import { emptyProgress, recordRound, serializeProgress, localDayKey } from '@reklue/shared/lib/brain-games'
import { guestBrain, useBrainStore } from '@reklue/shared/stores/brain-store'
import { brainStorageFor } from '../brain-ui'

const { auth } = vi.hoisted(() => ({ auth: { user: null as null | { id: string }, loading: false } }))
vi.mock('../../../stores/auth-store', () => ({
  useAuthStore: (select: (s: typeof auth) => unknown) => select(auth),
}))

import { useBrainHydrated } from '../useBrainHydrated'

describe('useBrainHydrated', () => {
  beforeEach(() => {
    localStorage.clear()
    auth.user = null
    auth.loading = false
    useBrainStore.getState().resetForSignOut()
  })

  it('waits while the session is still being restored', () => {
    auth.loading = true
    const { result } = renderHook(() => useBrainHydrated())
    expect(result.current).toBe(false)
    expect(useBrainStore.getState().storageKey).toBeNull()
  })

  it('a guest plays at once without a record', async () => {
    const { result } = renderHook(() => useBrainHydrated())
    await waitFor(() => expect(result.current).toBe(true))
    expect(useBrainStore.getState().storageKey).toBe(guestBrain.key)
    expect(useBrainStore.getState().cloudStatus).toBe('off')
  })

  it('ignores legacy guest data on play and on sign-in', async () => {
    localStorage.setItem('reeeeecall-brain:guest', serializeProgress(recordRound(emptyProgress(), 'schulte', { level: 2, correct: true, points: 10 }, localDayKey())))
    const { result, rerender } = renderHook(() => useBrainHydrated())
    await waitFor(() => expect(result.current).toBe(true))
    act(() => {
      auth.user = { id: 'u-1' }
    })
    rerender()
    await waitFor(() => expect(useBrainStore.getState().storageKey).toBe(brainStorageFor('u-1').key))
    expect(useBrainStore.getState().progress.totalRounds).toBe(0)
    expect(localStorage.getItem('reeeeecall-brain:guest')).not.toBeNull()
  })
})
