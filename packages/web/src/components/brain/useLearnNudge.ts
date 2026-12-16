import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDailyCards } from '@reklue/shared/hooks/useTrialRound'
import { guestAllowance } from '../../lib/guest-study'
import { STARTER_PACKS_PATH } from '../../lib/starter-paths'
import { localDayKey } from '@reklue/shared/lib/brain-games'
import { useBrainStore } from '@reklue/shared/stores/brain-store'
import { useAuthStore } from '../../stores/auth-store'
import { useTrackEvent } from '../../hooks/useTrackEvent'
import { countRound, loadNudgeState, pickNudge, recordNudge, saveNudgeState, type NudgeKind } from '../../lib/learn-nudge'

export function useGuestStudyPrompt(guest: boolean) {
  const { t } = useTranslation('common')
  const { remaining } = useDailyCards(guest ? guestAllowance : null)
  return {
    body: remaining ? t('starterPacks.guest.remaining', { left: remaining }) : t('starterPacks.guest.limit'),
    label: remaining ? t('starterPacks.title') : t('starterPacks.guest.more'),
    href: remaining ? STARTER_PACKS_PATH : '/auth/login?redirect=' + encodeURIComponent(STARTER_PACKS_PATH),
  }
}

/** Decides, once per mount (one finished round or session), whether a card shows — see learn-nudge.ts. */
export function useLearnNudge(options: { sessionEnd?: boolean; delayMs?: number } = {}) {
  const { sessionEnd = false, delayMs = 1200 } = options
  const guest = useAuthStore((s) => !s.user)
  const totalRounds = useBrainStore((s) => s.progress.totalRounds)
  const trackEvent = useTrackEvent()
  const [kind, setKind] = useState<NudgeKind | null>(null)
  // Decided once per mount; the timer may be scheduled twice (StrictMode re-runs effects), the
  // decision and the round count are not.
  const decision = useRef<{ picked: NudgeKind | null; day: string } | null>(null)
  useEffect(() => {
    if (!decision.current) {
      const day = localDayKey()
      const roundsThisVisit = countRound()
      const picked = pickNudge({
        guest, roundsThisVisit, totalRounds: guest ? roundsThisVisit : totalRounds, sessionEnd, state: loadNudgeState(), now: Date.now(), day, random: Math.random(),
      })
      decision.current = { picked, day }
    }
    const { picked, day } = decision.current
    if (!picked) return
    const timer = setTimeout(() => {
      saveNudgeState(recordNudge(loadNudgeState(), picked, Date.now(), day))
      trackEvent({ category: 'learn_bridge', action: 'nudge_shown', label: `${picked}:${guest ? 'guest' : 'member'}` })
      setKind(picked)
    }, delayMs)
    return () => clearTimeout(timer)
    // Decided once for the round that mounted this; later store changes do not re-decide.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return { kind, close: () => setKind(null) }
}
