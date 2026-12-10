import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { BookOpen, Brain, ShieldCheck, X } from 'lucide-react'
import { useBrainStore } from '@reklue/shared/stores/brain-store'
import { useAuthStore } from '../../stores/auth-store'
import { useTrackEvent } from '../../hooks/useTrackEvent'
import type { NudgeKind } from '../../lib/learn-nudge'
import { findTrialDeck } from '../../lib/trial-deck'
import { starterPackPath, STARTER_PACKS_PATH } from '../../lib/starter-paths'

export function LearnNudge({ kind, onClose }: { kind: NudgeKind; onClose: () => void }) {
  const { t, i18n } = useTranslation('brain')
  const navigate = useNavigate()
  const guest = useAuthStore((s) => !s.user)
  const totalRounds = useBrainStore((s) => s.progress.totalRounds)
  const trackEvent = useTrackEvent()
  const primary = useRef<HTMLButtonElement & HTMLAnchorElement>(null)
  const [opening, setOpening] = useState(false)
  const track = (action: string) => trackEvent({ category: 'learn_bridge', action, label: `${kind}:${guest ? 'guest' : 'member'}` })

  useEffect(() => {
    primary.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        track('nudge_dismiss')
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const dismiss = () => {
    track('nudge_dismiss')
    onClose()
  }
  const openTrial = async () => {
    track('nudge_learn_click')
    setOpening(true)
    const id = await findTrialDeck(i18n.language).catch(() => null)
    navigate(id ? starterPackPath(id) : STARTER_PACKS_PATH)
  }

  const learn = kind === 'learn'
  const primaryClass =
    'w-full min-h-14 flex items-center justify-center gap-2 rounded-2xl bg-brand text-brand-foreground text-lg font-bold border-none cursor-pointer no-underline hover:bg-brand-hover disabled:opacity-60'

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/50 p-4" onClick={dismiss} data-testid="learn-nudge">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="learn-nudge-title"
        className="relative w-full max-w-sm rounded-3xl bg-card p-6 shadow-2xl animate-in fade-in slide-in-from-bottom-4"
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" onClick={dismiss} aria-label={t('nudge.close')} className="absolute right-3 top-3 w-10 h-10 flex items-center justify-center rounded-full text-muted-foreground hover:bg-accent border-none bg-transparent cursor-pointer">
          <X className="w-5 h-5" aria-hidden="true" />
        </button>
        <div className="flex items-center gap-2 mb-4" aria-hidden="true">
          <span className="w-12 h-12 rounded-2xl bg-teal-500/15 text-teal-600 flex items-center justify-center"><Brain className="w-6 h-6" /></span>
          <span className="text-muted-foreground">→</span>
          <span className="w-12 h-12 rounded-2xl bg-brand/15 text-brand flex items-center justify-center">
            {learn ? <BookOpen className="w-6 h-6" /> : <ShieldCheck className="w-6 h-6" />}
          </span>
        </div>
        <h2 id="learn-nudge-title" className="text-xl font-extrabold text-foreground">
          {learn ? t('nudge.learn.title') : t('nudge.save.title', { count: totalRounds })}
        </h2>
        <p className="mt-2 text-base text-muted-foreground">{learn ? t(guest ? 'nudge.learn.bodyGuest' : 'nudge.learn.body') : t('nudge.save.body')}</p>
        <div className="mt-5 flex flex-col gap-2">
          {learn && !guest && (
            <Link ref={primary} to="/quick-study" onClick={() => track('nudge_learn_click')} className={primaryClass} data-testid="learn-nudge-primary">
              {t('nudge.learn.memberCta')}
            </Link>
          )}
          {learn && guest && (
            <button ref={primary} type="button" onClick={openTrial} disabled={opening} className={primaryClass} data-testid="learn-nudge-primary">
              {t('nudge.learn.guestCta')}
            </button>
          )}
          {!learn && (
            <Link
              ref={primary}
              to={`/auth/login?redirect=${encodeURIComponent('/brain')}`}
              onClick={() => track('nudge_signup_click')}
              className={primaryClass}
              data-testid="learn-nudge-primary"
            >
              {t('nudge.save.cta')}
            </Link>
          )}
          {learn && guest && (
            <Link to={`/auth/login?redirect=${encodeURIComponent('/brain')}`} onClick={() => track('nudge_signup_click')} className="text-center text-sm text-brand py-2 no-underline hover:underline">
              {t('nudge.learn.signupLink')}
            </Link>
          )}
          <button type="button" onClick={dismiss} className="w-full min-h-12 rounded-2xl bg-muted text-foreground text-base font-semibold border-none cursor-pointer hover:bg-accent">
            {learn ? t('nudge.keepPlaying') : t('nudge.later')}
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * The always-there way from a game to study (the card above is the occasional one): members go to
 * their due cards, guests to an official deck's trial study — no account needed.
 */
export function LearnLink({ className, children, source }: { className: string; children: ReactNode; source: string }) {
  const { i18n } = useTranslation('brain')
  const navigate = useNavigate()
  const guest = useAuthStore((s) => !s.user)
  const trackEvent = useTrackEvent()
  const [opening, setOpening] = useState(false)
  if (!guest) {
    return (
      <Link to="/quick-study" className={className} onClick={() => trackEvent({ category: 'learn_bridge', action: 'link_click', label: `${source}:member` })} data-testid={`learn-link-${source}`}>
        {children}
      </Link>
    )
  }
  return (
    <button
      type="button"
      disabled={opening}
      className={className}
      data-testid={`learn-link-${source}`}
      onClick={async () => {
        trackEvent({ category: 'learn_bridge', action: 'link_click', label: `${source}:guest` })
        setOpening(true)
        const id = await findTrialDeck(i18n.language).catch(() => null)
        navigate(id ? starterPackPath(id) : STARTER_PACKS_PATH)
      }}
    >
      {children}
    </button>
  )
}
