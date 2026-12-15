import type { useChartDate } from './useChartDate'

export function ChartDate({ cursor, label, values }: {
  cursor: ReturnType<typeof useChartDate>; label: string; values: string[]
}) {
  return <div className="my-2">
    <input type="range" aria-label={label} aria-valuetext={values.join(' · ')} data-chart-date
      className="block h-7 w-full cursor-ew-resize accent-brand" min="0" max={cursor.length - 1}
      value={cursor.index} onChange={e => cursor.setIndex(Number(e.currentTarget.value))} />
    <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-muted px-3 py-2 text-xs font-medium">
      {values.map((value, i) => <span key={i} className={i === 0 ? 'font-semibold text-brand' : ''}>{value}</span>)}
    </div>
  </div>
}
