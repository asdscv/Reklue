import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { Brain, Check, RotateCcw, Sparkles, X } from 'lucide-react'
import { useCardGuide } from '@reklue/shared/hooks/useCardGuide'
import { CardGuide, GuideToggle } from '../study/CardGuide'
import { useTrackEvent } from '../../hooks/useTrackEvent'
import { TRIAL_SIZE, drawTrial, trialCopy } from '@reklue/shared/lib/trial-study'

export interface TrialRow {
  term: string
  meaning: string
  example?: string
  exampleNote?: string
}

interface Card extends TrialRow {
  retry: boolean
}

/**
 * Ten of the deck's words as flashcards, right on its public page — no account, nothing saved.
 * A missed card comes back once at the end of the round; the score counts first answers only.
 * The end screen hands over to sign-up (guests) or the deck in the market (members), and back
 * to the brain games — the loop the games' learn card started.
 */
export function TrialStudy({
  rows, lang, termLang, listingId, signedIn, autoStart = false, continueTo, ordered = false,
}: {
  rows: TrialRow[]; lang: string; termLang?: string; listingId: string; signedIn: boolean; autoStart?: boolean
  continueTo?: string; ordered?: boolean
}) {
  const { t } = useTranslation('common')
  const copy = trialCopy(lang)
  const trackEvent = useTrackEvent()
  const [queue, setQueue] = useState<Card[] | null>(null)
  const [index, setIndex] = useState(0)
  const guide = useCardGuide(queue ? 'trial' : undefined, index)
  const [revealed, setRevealed] = useState(false)
  const [known, setKnown] = useState(0)
  const [total, setTotal] = useState(0)
  const rootRef = useRef<HTMLElement>(null)
  const target = continueTo ?? `/marketplace/${listingId}`
  const continueHref = signedIn ? target : `/auth/login?redirect=${encodeURIComponent(target)}`

  const start = () => {
    const drawn = (ordered ? rows.slice(0, TRIAL_SIZE) : drawTrial(rows)).map((r) => ({ ...r, retry: false }))
    setQueue(drawn)
    setTotal(drawn.length)
    setIndex(0)
    setKnown(0)
    setRevealed(false)
    trackEvent({ category: 'trial', action: 'start', label: listingId, value: drawn.length })
    requestAnimationFrame(() => rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  useEffect(() => {
    if (autoStart && rows.length > 0) start()
    // Started once when the page opens with ?study=1; later row changes do not restart a round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, rows.length > 0])

  if (rows.length < 3) return null
  const done = queue !== null && index >= queue.length
  const card = queue && !done ? queue[index] : null

  const answer = (knew: boolean) => {
    if (!queue || !card) return
    if (knew && !card.retry) setKnown((k) => k + 1)
    const next = !knew && !card.retry ? [...queue, { ...card, retry: true }] : queue
    setQueue(next)
    setRevealed(false)
    setIndex((i) => i + 1)
    if (index + 1 >= next.length) {
      trackEvent({ category: 'trial', action: 'done', label: listingId, value: known + (knew && !card.retry ? 1 : 0) })
    }
  }

  if (!queue) {
    return (
      <section className="mb-8 rounded-2xl border border-brand/30 bg-brand/5 p-5 flex flex-col sm:flex-row sm:items-center gap-4" lang={lang} data-testid="trial-study-start">
        <span className="w-12 h-12 rounded-2xl bg-brand text-brand-foreground flex items-center justify-center shrink-0" aria-hidden="true">
          <Sparkles className="w-6 h-6" />
        </span>
        <div className="flex-1 min-w-0">
          <p className="text-lg font-bold text-foreground">{copy.start}</p>
          <p className="text-sm text-muted-foreground">{copy.startHint}</p>
        </div>
        <button type="button" onClick={start} className="min-h-12 px-5 rounded-xl bg-brand text-brand-foreground text-base font-bold border-none cursor-pointer hover:bg-brand-hover" data-testid="trial-study-begin">
          {copy.start}
        </button>
      </section>
    )
  }

  const progress = card?.retry
    ? t('status.review', { lng: lang }) + ' ' + copy.progress(index - total + 1, queue.length - total)
    : copy.progress(Math.min(index + 1, total), total)

  return (
    <section ref={rootRef} className="mb-8 rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-sm scroll-mt-20" lang={lang} data-testid="trial-study" aria-live="polite">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
          <div className="h-full bg-brand transition-all" style={{ width: `${Math.min(100, (index / total) * 100)}%` }} />
        </div>
        <span className="text-sm tabular-nums text-muted-foreground">{progress}</span>
        {card && <GuideToggle guide={guide} lang={lang} />}
        <button type="button" onClick={() => setQueue(null)} aria-label={copy.close} className="w-9 h-9 flex items-center justify-center rounded-full text-muted-foreground hover:bg-accent border-none bg-transparent cursor-pointer">
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {card && (
        <div>
          <button
            type="button"
            onClick={() => setRevealed(true)}
            className="w-full min-h-48 rounded-2xl bg-muted flex flex-col items-center justify-center gap-3 p-6 text-center border-none cursor-pointer"
            data-testid="trial-card"
          >
            <span className="text-3xl sm:text-4xl font-extrabold text-foreground max-w-full [overflow-wrap:anywhere]" lang={termLang}>{card.term}</span>
            {revealed ? (
              <span className="max-w-full space-y-1 [overflow-wrap:anywhere]">
                <span className="block text-xl font-semibold text-brand">{card.meaning}</span>
                {card.example && <span className="block text-sm text-muted-foreground" lang={termLang}>{card.example}</span>}
                {card.exampleNote && <span className="block text-xs text-muted-foreground">{card.exampleNote}</span>}
              </span>
            ) : null}
          </button>
          <div className="mt-4">
            <CardGuide guide={guide} revealed={revealed} detail="trial" lang={lang} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {revealed ? (
              <>
                <button type="button" onClick={() => answer(false)} className="min-h-14 rounded-2xl bg-brand/10 text-brand text-base font-bold border-none cursor-pointer hover:bg-brand/15" data-testid="trial-unknown">
                  {copy.unknown}
                </button>
                <button type="button" onClick={() => answer(true)} className="min-h-14 rounded-2xl bg-brand text-brand-foreground text-base font-bold border-none cursor-pointer hover:bg-brand-hover" data-testid="trial-known">
                  {copy.known}
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setRevealed(true)} className="col-span-2 min-h-14 rounded-2xl bg-brand text-brand-foreground text-base font-bold border-none cursor-pointer hover:bg-brand-hover" data-testid="trial-reveal">
                {copy.reveal}
              </button>
            )}
          </div>
        </div>
      )}

      {done && (
        <div className="text-center space-y-4" data-testid="trial-done">
          <span className="mx-auto w-14 h-14 rounded-full bg-success/15 text-success flex items-center justify-center" aria-hidden="true">
            <Check className="w-7 h-7" />
          </span>
          <h3 className="text-2xl font-extrabold text-foreground">{copy.doneTitle(known, total || TRIAL_SIZE)}</h3>
          <p className="text-muted-foreground">{copy.doneBody}</p>
          <div className="flex flex-col gap-2">
            <Link
              to={continueHref}
              onClick={() => trackEvent({ category: 'trial', action: signedIn ? 'continue_member' : 'signup_click', label: listingId })}
              className="min-h-14 flex items-center justify-center rounded-2xl bg-brand text-brand-foreground text-lg font-bold no-underline hover:bg-brand-hover"
              data-testid="trial-continue"
            >
              {signedIn ? copy.memberCta : copy.saveCta}
            </Link>
            <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 text-sm break-keep">
              <button type="button" onClick={start} className="min-h-12 flex items-center justify-center gap-2 px-2 py-1 text-center rounded-2xl bg-muted text-foreground font-semibold border-none cursor-pointer hover:bg-accent">
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                {ordered || rows.length <= TRIAL_SIZE ? t('starterPacks.repeat', { lng: lang }) : copy.again}
              </button>
              <Link to="/brain" onClick={() => trackEvent({ category: 'trial', action: 'to_brain', label: listingId })} className="min-h-12 flex items-center justify-center gap-2 px-2 py-1 text-center rounded-2xl bg-muted text-foreground font-semibold no-underline hover:bg-accent">
                <Brain className="w-4 h-4" aria-hidden="true" />
                {copy.brain}
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
