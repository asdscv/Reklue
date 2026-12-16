import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { StarterPack } from '@reklue/shared/lib/starter-decks'
import { startStarterPack } from '@reklue/shared/stores/starter-decks'
import { starterPackPath, starterStudyPath } from '../lib/starter-paths'
import { useAuthStore } from '../stores/auth-store'
import { useOnboardingStore } from '../stores/onboarding-store'
import { useTrackEvent } from './useTrackEvent'

// Only a tap starts a round. A guest gets the public preview, members can study
// the selected free pack directly, including from a link restored after login.
export function useStarterLaunch() {
  const userId = useAuthStore((state) => state.user?.id ?? null)
  const navigate = useNavigate()
  const track = useTrackEvent()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const pending = useRef<StarterPack | null>(null)

  useEffect(() => () => { pending.current = null }, [userId])

  async function start(pack: StarterPack) {
    if (pending.current) return
    if (!userId) {
      navigate(starterPackPath(pack.id))
      return
    }
    pending.current = pack
    setBusyId(pack.id)
    setFailed(false)
    try {
      const result = await startStarterPack(userId, pack)
      if (pending.current !== pack) return
      if (!result) {
        setFailed(true)
        return
      }
      track({ category: 'trial', action: 'starter_account_start', label: pack.id })
      const onboarding = useOnboardingStore.getState()
      if (!onboarding.hydrated || !onboarding.isCompleted) {
        onboarding.dismiss()
        void onboarding.completeStep('quick_start').then(() => {
          if (useAuthStore.getState().user?.id === userId) return onboarding.skip()
        })
      }
      navigate(starterStudyPath(result.deckId), { replace: true })
    } catch {
      if (pending.current === pack) setFailed(true)
    } finally {
      if (pending.current === pack) {
        pending.current = null
        setBusyId(null)
      }
    }
  }

  return { userId, start, busyId, failed }
}
