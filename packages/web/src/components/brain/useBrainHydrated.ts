import { useEffect, useState } from 'react'
import { useBrainStore } from '@reklue/shared/stores/brain-store'
import { useAuthStore } from '../../stores/auth-store'
import { GUEST_BRAIN_KEY, adoptGuestBrain, brainStorageFor, guestBrainStorage } from './brain-ui'

/**
 * The account's cloud copy usually lands well under a second. Waiting this long for it keeps a new
 * browser from showing (and starting a round at) level 1 on a record the account has long passed;
 * after it the device copy plays on and the cloud merges in when it arrives.
 */
const CLOUD_WAIT_MS = 2_000

/**
 * Loads the player's progress; true once it is the current player's (and, for an account, the
 * cloud answered or the wait ran out).
 *
 * Signed out, the games still play: the record lives in this browser under a guest key and is
 * never synced. On sign-in the guest record is merged into the account's before the account's
 * storage loads, so a visitor who signs up after a few rounds keeps the levels they reached.
 */
export function useBrainHydrated(): boolean {
  const userId = useAuthStore((s) => s.user?.id)
  const authLoading = useAuthStore((s) => s.loading)
  const hydrate = useBrainStore((s) => s.hydrate)
  const storageKey = useBrainStore((s) => s.storageKey)
  const cloudReady = useBrainStore((s) => s.cloudReady)
  const expectedKey = authLoading ? null : userId ? brainStorageFor(userId).key : GUEST_BRAIN_KEY
  const local = expectedKey !== null && storageKey === expectedKey
  const [waitedFor, setWaitedFor] = useState<string | null>(null)
  useEffect(() => {
    // Until the session is known, loading the guest record would flash level 1 at a member.
    if (authLoading) return
    if (userId) {
      adoptGuestBrain(userId)
      hydrate(brainStorageFor(userId))
    } else {
      hydrate(guestBrainStorage())
    }
  }, [userId, authLoading, hydrate])
  useEffect(() => {
    if (!local || cloudReady || !storageKey) return
    const t = setTimeout(() => setWaitedFor(storageKey), CLOUD_WAIT_MS)
    return () => clearTimeout(t)
  }, [local, cloudReady, storageKey])
  return local && (cloudReady || waitedFor === storageKey)
}
