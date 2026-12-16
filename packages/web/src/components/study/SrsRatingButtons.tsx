import { Check, RotateCcw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { Card, SrsSettings } from '../../types/database'
import { previewIntervals, type SrsRating } from '@reklue/shared/lib/srs'

interface SrsRatingButtonsProps {
  card: Card
  srsSettings?: SrsSettings | null
  simple?: boolean
  disabled?: boolean
  onRate: (rating: SrsRating) => void
}

const buttons: { rating: SrsRating; key: string; color: string }[] = [
  { rating: 'again', key: '1', color: 'bg-destructive hover:bg-destructive-hover active:bg-destructive active:scale-95' },
  { rating: 'hard', key: '2', color: 'bg-warning hover:bg-amber-600 active:bg-amber-700 active:scale-95' },
  { rating: 'good', key: '3', color: 'bg-brand hover:bg-brand-hover active:bg-brand active:scale-95' },
  { rating: 'easy', key: '4', color: 'bg-success hover:bg-success active:bg-green-700 active:scale-95' },
]

export function SrsRatingButtons({ card, srsSettings, onRate, simple, disabled }: SrsRatingButtonsProps) {
  const { t } = useTranslation('study')
  const intervals = previewIntervals(card, srsSettings ?? undefined)

  if (simple) return (
    <div className="grid grid-cols-2 gap-3">
      {(['again', 'good'] as const).map(rating => {
        const Icon = rating === 'again' ? RotateCcw : Check
        return (
          <button type="button" key={rating} disabled={disabled}
            onClick={() => { navigator.vibrate?.(10); onRate(rating) }}
            className={`flex flex-col items-center justify-center gap-1 rounded-2xl px-2 py-3 min-h-18 font-bold cursor-pointer motion-safe:transition active:scale-[.98] ${rating === 'again'
              ? 'bg-brand/10 text-brand hover:bg-brand/15' : 'bg-brand text-brand-foreground hover:bg-brand-hover'}`}>
            <span className="inline-flex items-center justify-center gap-1.5">
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {t(`common:quickRound.${rating}`)}
            </span>
            <span className="text-xs font-medium">{t('common:cardGuide.next', { time: intervals[rating] })}</span>
          </button>
        )
      })}
    </div>
  )

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
      {buttons.map((btn) => (
        <button
          type="button"
          disabled={disabled}
          key={btn.rating}
          onClick={() => { navigator.vibrate?.(10); onRate(btn.rating) }}
          className={`py-3 sm:py-4 text-white rounded-lg font-medium transition-all flex flex-col items-center gap-0.5 sm:gap-1 cursor-pointer ${btn.color}`}
        >
          <span className="text-base sm:text-lg">{t(`srsRating.${btn.rating}`)}</span>
          <span className="text-xs opacity-80">{intervals[btn.rating]}</span>
        </button>
      ))}
    </div>
  )
}
