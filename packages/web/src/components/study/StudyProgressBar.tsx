interface StudyProgressBarProps {
  compact?: boolean
  current: number
  total: number
}

export function StudyProgressBar({ current, total, compact }: StudyProgressBarProps) {
  const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0

  return (
    <div className="flex min-w-0 items-center gap-3 sm:gap-4 flex-1">
      <div className="flex-1 h-1.5 bg-accent rounded-full overflow-hidden relative">
        <div
          className={compact ? 'absolute inset-0 bg-brand motion-safe:transition-all' : 'absolute inset-0 bg-gradient-to-r from-red-500 via-amber-500 to-green-500 transition-all duration-300'}
          style={{ clipPath: `inset(0 ${100 - pct}% 0 0)` }}
        />
      </div>
      <span className="text-xs sm:text-sm font-medium text-foreground whitespace-nowrap">
        {current}/{total}
      </span>
    </div>
  )
}
