import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, ChevronLeft, ChevronRight, MoveHorizontal, RotateCcw } from 'lucide-react'
import { trialCopy } from '@reklue/shared/lib/trial-study'
import { trialSwipeDistance, trialSwipeRating } from '@reklue/shared/lib/trial-swipe'
import './trial-swipe.css'

type Point = { id: number; x: number; y: number }

// On the question side a drag must not be interpreted as a tap and spend a card.
export function TrialPrompt({ children, className, reveal }: {
  children: ReactNode; className: string; reveal: () => void
}) {
  const down = useRef<Point | null>(null)
  const moved = useRef(false)
  return (
    <button type="button" data-testid="trial-card" className={className}
      onPointerDown={e => {
        down.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
        moved.current = false
      }}
      onPointerMove={e => {
        const pt = down.current
        if (pt && pt.id === e.pointerId && Math.hypot(e.clientX - pt.x, e.clientY - pt.y) > 10) moved.current = true
      }}
      onPointerUp={() => { down.current = null }}
      onPointerCancel={() => { down.current = null; moved.current = true }}
      onClick={e => { if (!e.detail || !moved.current) reveal() }}>
      {children}
    </button>
  )
}

// Mounted only for a revealed card. The entire surface, including the hint, is draggable.
export function TrialSwipe({ children, lang, onAnswer }: {
  children: ReactNode; lang: string; onAnswer: (known: boolean) => void
}) {
  const { t } = useTranslation('common')
  const copy = trialCopy(lang)
  const hint = t('cardGuide.swipe', { lng: lang })
  const surface = useRef<HTMLDivElement>(null)
  const face = useRef<HTMLDivElement>(null)
  const start = useRef<Point | null>(null)
  const committing = useRef(false)
  const [progress, setProgress] = useState(0)
  const ready = Math.abs(progress) >= 1
  const preview = Math.abs(progress) > 0.14
  const right = progress > 0
  const Icon = !preview ? MoveHorizontal : right ? Check : RotateCcw

  useEffect(() => {
    surface.current?.focus({ preventScroll: true })
  }, [])

  function commit(known: boolean) {
    if (committing.current) return
    committing.current = true
    const el = face.current
    if (el?.animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setProgress(known ? 1 : -1)
      const out = el.animate([{ transform: getComputedStyle(el).transform }, {
        transform: 'translateX(' + (known ? 95 : -95) + '%)', opacity: 0,
      }], { duration: 155, easing: 'ease-out', fill: 'forwards' })
      out.onfinish = () => { if (el.isConnected) onAnswer(known) }
    } else onAnswer(known)
  }

  function move(e: PointerEvent<HTMLDivElement>, release: boolean) {
    const origin = start.current
    if (origin?.id !== e.pointerId || committing.current) return
    const dx = e.clientX - origin.x
    const dy = e.clientY - origin.y
    const width = e.currentTarget.clientWidth
    // Leave vertical intent to the browser, even if the finger later drifts sideways.
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
      start.current = null
      setProgress(0)
      return
    }
    if (release) {
      start.current = null
      const rating = trialSwipeRating(dx, dy, width)
      if (rating === null) setProgress(0)
      else commit(rating)
    } else {
      const distance = trialSwipeDistance(width)
      setProgress(Math.abs(dx) < Math.abs(dy) * 1.4 ? 0 : Math.max(-1.4, Math.min(1.4, dx / distance)))
    }
  }

  function cancel(e: PointerEvent<HTMLDivElement>) {
    if (start.current?.id !== e.pointerId) return
    start.current = null
    setProgress(0)
  }

  return (
    <div ref={surface} tabIndex={-1} role="group" aria-label={hint} aria-keyshortcuts="ArrowLeft ArrowRight"
      className="trial-swipe" data-testid="trial-swipe" data-active={preview ? right ? 'right' : 'left' : undefined}
      data-ready={ready || undefined}
      onPointerDown={e => {
        if (e.button !== 0 || committing.current || (e.target instanceof Element && e.target.closest('button'))) return
        if (!e.isPrimary) {
          start.current = null
          setProgress(0)
          return
        }
        start.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
        e.currentTarget.setPointerCapture(e.pointerId)
      }}
      onPointerMove={e => move(e, false)} onPointerUp={e => move(e, true)}
      onPointerCancel={cancel} onLostPointerCapture={cancel}
      onKeyDown={e => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.repeat || e.defaultPrevented) return
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          commit(e.key === 'ArrowRight')
        }
      }}>
      <div className="trial-viewport">
        <div ref={face} className="trial-face" data-testid="trial-card"
          style={{ transform: 'translateX(' + progress * 56 + 'px) rotate(' + progress * 3 + 'deg)' }}>
          {children}
        </div>
      </div>
      <div aria-hidden="true" className="trial-instructions">
        <span>{preview ? right ? copy.known : copy.unknown : hint}</span>
        <div className="trial-track">
          <ChevronLeft size={20} /><ChevronRight size={20} />
          <div className="trial-thumb" style={{ transform: 'translateX(' + Math.max(-1, Math.min(1, progress)) * 70 + 'px)' }}>
            <Icon size={22} />
          </div>
        </div>
      </div>
      <div className="sr-only focus-within:not-sr-only focus-within:flex focus-within:justify-around">
        <button type="button" onClick={() => commit(false)}>{copy.unknown}</button>
        <button type="button" onClick={() => commit(true)}>{copy.known}</button>
      </div>
    </div>
  )
}
