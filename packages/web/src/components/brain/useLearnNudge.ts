import { useEffect, useRef, useState } from 'react'
import { localDayKey } from '@reklue/shared/lib/brain-games'
import { useBrainStore } from '@reklue/shared/stores/brain-store'
import { useAuthStore } from '../../stores/auth-store'
import { useTrackEvent } from '../../hooks/useTrackEvent'
import { countRound, loadNudgeState, pickNudge, recordNudge, saveNudgeState, type NudgeKind } from '../../lib/learn-nudge'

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
      const picked = pickNudge({
        guest, roundsThisVisit: countRound(), totalRounds, sessionEnd, state: loadNudgeState(), now: Date.now(), day, random: Math.random(),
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
