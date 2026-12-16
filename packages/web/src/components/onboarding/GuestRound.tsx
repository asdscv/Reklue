import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Check, RotateCcw } from 'lucide-react'
import { useTrialRound } from '@reklue/shared/hooks/useTrialRound'
import { trialCopy, type TrialRow } from '@reklue/shared/lib/trial-study'
import { guestAllowance } from '../../lib/guest-study'
import { GUEST_GAME_PATH, starterPackPath, STARTER_PACKS_PATH } from '../../lib/starter-paths'
import { useTrackEvent } from '../../hooks/useTrackEvent'
import { GuestStep } from './GuestStart'

export function GuestFinish({ packId, score, onBack, extra }: {
  packId?: string; score?: string; onBack: () => void; extra?: () => void
}) {
  const { t } = useTranslation('common')
  const track = useTrackEvent()
  const target = packId ? starterPackPath(packId) : STARTER_PACKS_PATH
  return (
    <GuestStep onBack={onBack}>
      <div className="guest-center guest-enter" data-testid={score ? 'trial-done' : 'guest-limit'} role="status">
        <span className="mb-8 grid size-20 place-items-center rounded-full bg-emerald-100 text-emerald-800 ring-[10px] ring-emerald-500/5"><Check className="size-10" strokeWidth={3} /></span>
        <h1 className="guest-title">{score ?? t('starterPacks.guest.limit')}</h1>
        {!extra && <p className="mt-4 text-base text-muted-foreground">{t('starterPacks.guest.refill')}</p>}
      </div>
      <div className="guest-actions">
        {extra && <button type="button" className="guest-primary" onClick={extra}>{t('starterPacks.guest.resume')}</button>}
        <Link to={'/auth/login?redirect=' + encodeURIComponent(target)} data-testid="trial-continue"
          onClick={() => track({ category: 'trial', action: 'signup_click', label: packId })}
          className={extra ? 'guest-link' : 'guest-primary'}>{t('starterPacks.guest.more')}<ArrowRight className="size-5" /></Link>
        {!extra && <Link to={GUEST_GAME_PATH} className="guest-link">{t('starterPacks.guest.play')}</Link>}
      </div>
    </GuestStep>
  )
}

export function GuestRound({ listingId, rows, termLang, onExit }: {
  listingId: string; rows: TrialRow[]; termLang: string; onExit: () => void
}) {
  const { t, i18n } = useTranslation('common')
  const copy = trialCopy(i18n.resolvedLanguage || i18n.language)
  const track = useTrackEvent()
  const navigate = useNavigate()
  const round = useTrialRound({
    rows, listingId, autoStart: true, allowance: guestAllowance,
    onStart: size => track({ category: 'trial', action: 'start', label: listingId, value: size }),
    onDone: () => track({ category: 'trial', action: 'done', label: listingId }),
  })
  const { card, revealed, step, steps, index, reveal, answer } = round

  useEffect(() => {
    if (!card || round.blocked) return
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return
      if (event.target instanceof HTMLElement && event.target.closest('button,a,input,textarea,select,[contenteditable]')) return
      if (!revealed && event.code === 'Space') {
        event.preventDefault()
        void reveal()
      } else if (revealed && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault()
        answer(event.key === 'ArrowRight')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [card, round.blocked, revealed, reveal, answer])

  if (round.blocked || round.done) return (
    <GuestFinish packId={listingId} onBack={round.remaining ? onExit : () => navigate('/', { replace: true })}
      score={round.done ? copy.doneTitle(round.known, round.total) : undefined}
      extra={round.remaining > 0 ? round.start : undefined} />
  )
  if (!card) return null
  return (
    <GuestStep onBack={onExit} label={copy.close} progress={<>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div className={'h-full rounded-full motion-safe:transition-[width] ' + (card.retry ? 'bg-success' : 'bg-brand')}
          style={{ width: (step / steps * 100) + '%' }} />
      </div>
      <span className="text-sm font-semibold tabular-nums text-muted-foreground">
        {card.retry ? t('status.review') + ' ' : ''}{copy.progress(step, steps)}
      </span>
    </>}>
      <div key={index} className="guest-center guest-enter" aria-live="polite" aria-atomic="true">
        <button type="button" className="flex w-full flex-1 flex-col items-center justify-center py-8 text-center enabled:cursor-pointer"
          data-testid="trial-card" disabled={revealed} onClick={() => void reveal()}>
          <span lang={termLang} className="max-w-full text-balance text-[clamp(2.2rem,9vw,3.65rem)] font-extrabold leading-tight tracking-tight">{card.term}</span>
          {revealed && <span className="guest-enter mt-5 flex max-w-full flex-col items-center">
            <span className="text-2xl font-bold leading-snug text-brand sm:text-3xl">{card.meaning}</span>
            {card.example && <span className="mt-8 text-lg text-muted-foreground" lang={termLang}>{card.example}</span>}
            {card.exampleNote && <span className="mt-1 text-base text-muted-foreground">{card.exampleNote}</span>}
          </span>}
        </button>
      </div>
      <div className="guest-actions">
        <p className="pb-2 text-center text-sm text-muted-foreground">
          {revealed ? t(card.retry ? 'starterPacks.guest.recallAgain' : 'cardGuide.compare') : t('starterPacks.recall')}
        </p>
        {revealed ? (
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => answer(false)} className="guest-primary guest-again" data-testid="trial-unknown">
              <RotateCcw className="size-4 shrink-0" />{copy.unknown}
            </button>
            <button type="button" onClick={() => answer(true)} className="guest-primary" data-testid="trial-known">
              <Check className="size-5 shrink-0" />{copy.known}
            </button>
          </div>
        ) : <button type="button" className="guest-primary" onClick={() => void reveal()} data-testid="trial-reveal">{copy.reveal}</button>}
      </div>
    </GuestStep>
  )
}
