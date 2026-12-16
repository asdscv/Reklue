import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Zap } from 'lucide-react'
import type { ArticleCheck } from '../../lib/article-check'
import { useTrackEvent } from '../../hooks/useTrackEvent'

export function ArticleQuestion({ check, children }: { check: ArticleCheck; children: ReactNode }) {
  const { t } = useTranslation('content')
  const track = useTrackEvent()
  const [choice, choose] = useState<string | null>(null)
  const answered = choice !== null

  function answer(label: string) {
    if (answered) return
    choose(label)
    track({ category: 'content', action: 'quick_check_answer', value: Number(label === check.correct) })
  }

  return (
    <aside data-app-cta="answer" className="my-8 rounded-2xl border border-brand/25 bg-brand/5 p-4 sm:p-6">
      <fieldset>
        <legend className="flex items-center gap-2 font-bold text-brand">
          <Zap size={18} aria-hidden="true" />
          {t(check.prompt.includes('____') ? 'quickCheck.blank' : 'quickCheck.question')}
        </legend>
        <p className="my-4 text-base leading-relaxed text-foreground [overflow-wrap:anywhere] sm:text-lg">
          {check.prompt}
        </p>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
          {check.answers.map((label) => {
            const right = answered && check.correct === label
            return (
              <button key={label} type="button" aria-disabled={answered}
                onClick={() => answer(label)}
                className={'flex min-h-12 min-w-0 items-center justify-center gap-2 rounded-xl border px-4 py-2 font-semibold [overflow-wrap:anywhere] transition-colors focus-visible:outline-2 focus-visible:outline-brand ' +
                  (right ? 'border-brand bg-brand text-brand-foreground'
                    : answered ? 'border-border bg-card text-muted-foreground'
                      : 'cursor-pointer border-border bg-card text-foreground hover:border-brand hover:text-brand')}>
                {right && <Check className="shrink-0" size={17} aria-hidden="true" />}
                {label}
              </button>
            )
          })}
        </div>
      </fieldset>
      <div role="status">
        {answered && <p className="mt-4 font-medium text-foreground [overflow-wrap:anywhere]">
          {choice === check.correct ? t('quickCheck.right') : t('quickCheck.answer', { answer: check.correct })}
        </p>}
      </div>
      {answered && children}
    </aside>
  )
}
