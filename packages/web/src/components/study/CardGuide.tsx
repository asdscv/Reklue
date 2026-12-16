import { CircleCheck, CircleHelp } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { useCardGuide } from '@reklue/shared/hooks/useCardGuide'

type Guide = ReturnType<typeof useCardGuide>

export function GuideToggle({ guide, lang }: { guide: Guide; lang?: string }) {
  const { t } = useTranslation('common')
  const label = t('cardGuide.help', { lng: lang })
  return (
    <button type="button" aria-label={label} title={label} aria-pressed={guide.visible}
      onClick={guide.toggle} data-testid="card-guide-toggle"
      className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-accent aria-pressed:bg-brand/10 aria-pressed:text-brand">
      <CircleHelp className="size-5" aria-hidden="true" />
    </button>
  )
}

export function CardGuide({ guide, revealed, detail, lang }: {
  guide: Guide
  revealed: boolean
  detail: 'simple' | 'detailed' | 'swipe' | 'trial'
  lang?: string
}) {
  const { t } = useTranslation('common')
  const copy = (key: string) => t(`cardGuide.${key}`, { lng: lang })
  if (!guide.visible && (!guide.celebrate || revealed)) return null
  return (
    <div role="status" aria-atomic="true" data-testid="card-guide"
      className="mb-4 text-center break-keep [overflow-wrap:anywhere] text-foreground">
      {guide.visible ? (
        <>
          <p className="flex items-center justify-center gap-2 text-base font-bold tracking-tight sm:text-lg">
            <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand/10 text-sm font-bold text-brand" aria-hidden="true">
              {revealed ? 2 : 1}
            </span>
            {revealed ? copy('compare') : detail === 'trial' ? t('starterPacks.recall', { lng: lang }) : copy('recall')}
          </p>
          <p className="mt-1.5 text-sm text-muted-foreground">{copy(revealed ? detail : 'hint')}</p>
        </>
      ) : (
        <p className="flex items-center justify-center gap-2 text-sm font-semibold text-brand">
          <CircleCheck aria-hidden="true" className="size-5 shrink-0" />
          {copy('firstDone')}
        </p>
      )}
    </div>
  )
}
