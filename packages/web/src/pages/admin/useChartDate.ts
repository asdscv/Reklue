import { useState } from 'react'

export function useChartDate(length: number) {
  const [index, setIndex] = useState(length - 1)
  const point = ({ activeTooltipIndex }: { activeTooltipIndex?: string | number | null }) => {
    if (activeTooltipIndex == null) return
    const next = Number(activeTooltipIndex)
    if (Number.isInteger(next) && next >= 0 && next < length) setIndex(next)
  }
  return { index, length, setIndex, point }
}
