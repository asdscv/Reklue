import { useTranslation } from 'react-i18next'
import { ArrowRight, BookOpen, ChevronDown, Loader2, SlidersHorizontal } from 'lucide-react'
import { SUPPORTED_LANGS, type LangCode } from '@reklue/shared/lib/deck-audience'
import { starterLanguageLabel, starterPackTitle, STARTER_ROUND_SIZE, type StarterPack } from '@reklue/shared/lib/starter-decks'
import { useStarterPacks } from '@reklue/shared/stores/use-starter-packs'

export function StarterPackPicker({
  userId,
  busyId,
  onPick,
  limit = STARTER_ROUND_SIZE,
}: {
  limit?: number
  userId: string | null
  busyId?: string | null
  onPick: (pack: StarterPack) => void
}) {
  const { t, i18n } = useTranslation('common')
  const locale = i18n.resolvedLanguage || i18n.language
  const picker = useStarterPacks(locale, userId)

  const { recommended, selected, expanded } = picker
  const showOptions = expanded || (!recommended && !picker.loading)

  return (
    <div className="space-y-5" data-testid="starter-pack-picker">
      {picker.loading && <div role="status" className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{t('starterPacks.loading')}
      </div>}

      {picker.failed && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
        <p className="text-destructive">{t('starterPacks.loadFailed')}</p>
        <button type="button" onClick={picker.retry} className="min-h-11 font-medium text-brand underline">
          {t('starterPacks.retry')}
        </button>
      </div>}

      {!picker.loading && !picker.failed && !picker.selected && (
        <p className="text-sm text-muted-foreground">{t('starterPacks.empty')}</p>
      )}

      {recommended && selected && !expanded && (
        <div className="space-y-4 rounded-2xl border border-brand/20 bg-brand/5 p-5">
          <div className="flex items-center gap-2 text-sm font-medium text-brand">
            <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
            {t('starterPacks.pair', {
              learning: starterLanguageLabel(selected.language, locale),
              explanation: starterLanguageLabel(picker.explanation, locale),
            })}
          </div>
          <p className="text-xl font-bold leading-snug text-foreground [overflow-wrap:anywhere]" lang={picker.explanation}>
            {starterPackTitle(recommended, picker.explanation)}
          </p>
          <button type="button" onClick={() => onPick(recommended)} disabled={!!busyId}
            data-testid={`quick-start-deck-${recommended.id}`}
            className="flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand px-4 py-3 font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-60">
            {t('starterPacks.tryCount', { count: Math.min(recommended.card_count, limit) })}
            {busyId === recommended.id
              ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" aria-hidden="true" />
              : <ArrowRight className="h-5 w-5 shrink-0" aria-hidden="true" />}
          </button>
        </div>
      )}

      {(recommended || expanded) && (
        <button type="button" aria-expanded={showOptions} disabled={!!busyId} onClick={picker.toggleOptions}
          className="flex min-h-11 w-full cursor-pointer items-center gap-2 text-sm font-semibold text-foreground hover:text-brand">
          <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t('starterPacks.change')}
          <ChevronDown className={`ml-auto h-4 w-4 shrink-0 ${showOptions ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      )}
      {showOptions && <div className="space-y-4">
        <label className="block space-y-1.5">
          <span className="flex items-center gap-2 text-sm font-medium text-foreground">
            {t('starterPacks.explanation')}
          </span>
          <select
            value={picker.explanation}
            disabled={!!busyId}
            onChange={(event) => picker.setExplanation(event.currentTarget.value as LangCode)}
            className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-foreground"
            data-testid="starter-explanation"
          >
            {SUPPORTED_LANGS.map((language) => (
              <option key={language} value={language}>{starterLanguageLabel(language, locale)}</option>
            ))}
          </select>
        </label>

        {selected && <>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">{t('starterPacks.learning')}</legend>
            <div className="flex flex-wrap gap-2">
              {picker.groups.map(({ language }) => (
                <button
                  key={language}
                  type="button"
                  aria-pressed={selected.language === language}
                  disabled={!!busyId}
                  onClick={() => picker.setLearning(language)}
                  className={selected.language === language
                    ? 'min-h-11 rounded-full border border-brand bg-brand/10 px-3 text-sm font-semibold text-brand'
                    : 'min-h-11 rounded-full border border-border bg-card px-3 text-sm text-foreground hover:border-brand'}
                  data-testid={`starter-learning-${language}`}
                >
                  {starterLanguageLabel(language, locale)}
                </button>
              ))}
            </div>
          </fieldset>
          <ul className="space-y-2">
            {selected.packs.map((pack) => (
              <li key={pack.id}>
                <button
                  type="button"
                  onClick={() => onPick(pack)}
                  disabled={!!busyId}
                  className="flex min-h-16 w-full items-center gap-3 rounded-xl border border-border bg-card px-3 py-2 text-left hover:border-brand disabled:opacity-60"
                  data-testid={`quick-start-deck-${pack.id}`}
                >
                  <BookOpen className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-foreground">{starterPackTitle(pack, picker.explanation)}</span>
                    <span className="block text-sm text-muted-foreground">
                      {t('starterPacks.tryCount', { count: Math.min(pack.card_count, limit) })}
                    </span>
                  </span>
                  {busyId === pack.id
                    ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                    : <ArrowRight className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
        </>}
      </div>}
    </div>
  )
}
