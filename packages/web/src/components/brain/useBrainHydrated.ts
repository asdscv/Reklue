import { useEffect, useState } from 'react'
import { guestBrain, useBrainStore } from '@reklue/shared/stores/brain-store'
import { useAuthStore } from '../../stores/auth-store'
import { brainStorageFor } from './brain-ui'

/**
 * The account's cloud copy usually lands well under a second. Waiting this long for it keeps a new
 * browser from showing (and starting a round at) level 1 on a record the account has long passed;
 * after it the device copy plays on and the cloud merges in when it arrives.
 */
const CLOUD_WAIT_MS = 2_000

/**
 * Loads the player's progress; true once it is the current player's (and, for an account, the
 * cloud answered or the wait ran out).
 */
export function useBrainHydrated(): boolean {
  const userId = useAuthStore((s) => s.user?.id)
  const authLoading = useAuthStore((s) => s.loading)
  const hydrate = useBrainStore((s) => s.hydrate)
  const storageKey = useBrainStore((s) => s.storageKey)
  const cloudReady = useBrainStore((s) => s.cloudReady)
  const expectedKey = authLoading ? null : userId ? brainStorageFor(userId).key : guestBrain.key
  const local = expectedKey !== null && storageKey === expectedKey
  const [waitedFor, setWaitedFor] = useState<string | null>(null)
  useEffect(() => {
    // Until the session is known, loading the guest record would flash level 1 at a member.
    if (authLoading) return
    hydrate(userId ? brainStorageFor(userId) : guestBrain)
  }, [userId, authLoading, hydrate])
  useEffect(() => {
    if (!local || cloudReady || !storageKey) return
    const t = setTimeout(() => setWaitedFor(storageKey), CLOUD_WAIT_MS)
    return () => clearTimeout(t)
  }, [local, cloudReady, storageKey])
  return local && (cloudReady || waitedFor === storageKey)
}
