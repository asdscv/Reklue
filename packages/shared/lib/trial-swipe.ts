// Use logical pixels on both platforms. A fling still needs real horizontal travel.
export function trialSwipeDistance(width: number) {
  'worklet'
  return Math.min(84, Math.max(52, width * 0.2))
}

export function trialSwipeRating(dx: number, dy: number, width: number): boolean | null {
  'worklet'
  if (Math.abs(dx) < trialSwipeDistance(width) || Math.abs(dx) < Math.abs(dy) * 1.4) return null
  return dx > 0
}
