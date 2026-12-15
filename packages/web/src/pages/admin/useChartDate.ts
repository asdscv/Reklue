import { useState } from 'react'

export function useChartDate(length: number, initialIndex = -1) {
  // Periods share their right edge. Keep the selected day when the window changes.
  const [offset, setOffset] = useState(() => initialIndex >= 0 && initialIndex < length ? length - 1 - initialIndex : 0)
  const index = Math.max(0, length - 1 - offset)
  const setIndex = (next: number) => setOffset(length - 1 - next)
  const point = ({ activeTooltipIndex }: { activeTooltipIndex?: string | number | null }) => {
    if (activeTooltipIndex == null) return
    const next = Number(activeTooltipIndex)
    if (Number.isInteger(next) && next >= 0 && next < length) setIndex(next)
  }
  return { index, length, setIndex, point }
}
