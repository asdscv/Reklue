import { useEffect, useState } from 'react'
import { getStorage } from '../adapters'

interface Guide {
  key: string
  // Number of completed ratings when help opened, so any input method
  // (buttons, keyboard or swipe) advances past the hint.
  at: number | null
  first: boolean
}

async function remember(key: string) {
  try { await getStorage().setItem(key, '1') } catch { /* Storage is optional. */ }
}

export function useCardGuide(scope: string | undefined, completed: number) {
  const key = scope ? `reklue.first-card.v1.${scope}` : ''
  const [guide, setGuide] = useState<Guide | null>(null)
  const current = guide?.key === key ? guide : null
  const visible = !!key && current?.at === completed

  useEffect(() => {
    if (!key) return
    let active = true
    async function load() {
      let seen = false
      try { seen = (await getStorage().getItem(key)) === '1' } catch { /* Show locally. */ }
      if (active) setGuide(prev => prev?.key === key ? prev : { key, at: seen ? null : 0, first: !seen })
    }
    void load()
    return () => { active = false }
  }, [key])

  // Opening the card or revealing the answer is not yet a completed lesson.
  // Keep the hint if the learner leaves without choosing a rating.
  useEffect(() => {
    if (!current || completed === current.at) return
    if (current.at !== null) {
      if (current.first) void remember(current.key)
      setGuide({ ...current, at: null, first: current.first && completed === 1 })
    } else if (current.first && completed !== 1) {
      // Undo and a restarted trial should not repeat the first-card feedback.
      setGuide({ ...current, first: false })
    }
  }, [current, completed])

  function toggle() {
    if (!key) return
    if (visible) void remember(key)
    setGuide({ key, at: visible ? null : completed, first: false })
  }

  return { visible, toggle, celebrate: !!current?.first && completed === 1 }
}
