import { useTranslation } from 'react-i18next'
import type { FaqBlock as FaqBlockType } from '../../../types/content-blocks'
import { stripMarkdownText } from '../../../lib/content-blocks'

/**
 * Article FAQ. Every answer is visible without a click: the crawler page declares the same pairs
 * as FAQPage JSON-LD, and structured data must match what readers can see.
 */
export function FaqBlock({ props }: { props: FaqBlockType['props'] }) {
  const { t } = useTranslation('content')
  const items = (props.items || []).filter((it) => it?.question?.trim() && it?.answer?.trim())
  if (items.length === 0) return null
  return (
    <section className="my-10" data-block="faq">
      <h2 className="text-2xl sm:text-3xl font-bold text-foreground mb-5">
        {props.title ? stripMarkdownText(props.title) : t('faq.title', 'FAQ')}
      </h2>
      <dl className="divide-y divide-border rounded-2xl border border-border bg-card">
        {items.map((item, i) => (
          <div key={i} className="p-5 sm:p-6">
            <dt className="font-semibold text-foreground">{stripMarkdownText(item.question)}</dt>
            <dd className="mt-2 text-muted-foreground leading-relaxed">{stripMarkdownText(item.answer)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
