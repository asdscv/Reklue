import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { drawTrial, TRIAL_SIZE, type TrialRow } from '../lib/trial-study'
import type { GuestAllowance } from '../lib/guest-study'

interface Card extends TrialRow { retry: boolean }
interface Round {
  day: string
  queue: Card[]
  total: number
  index: number
  revealed: boolean
  known: number
}

const memberSnapshot = () => 'member/' + TRIAL_SIZE
const noSubscription = () => () => {}

export function useDailyCards(allowance: GuestAllowance | null) {
  const read = allowance?.snapshot ?? memberSnapshot
  const [day, left] = useSyncExternalStore(allowance?.subscribe ?? noSubscription, read, read).split('/')
  // Local midnight, including 23/25-hour days. The platform listener also wakes suspended apps.
  useEffect(() => {
    if (!allowance) return
    const now = new Date()
    const next = new Date(now)
    next.setHours(24, 0, 0, 0)
    const timer = setTimeout(allowance.refresh, next.getTime() - now.getTime() + 50)
    return () => clearTimeout(timer)
  }, [allowance, day])
  return { day, remaining: Number(left) }
}

export function useTrialRound({ rows, listingId, allowance, ordered, autoStart, onStart, onDone }: {
  rows: TrialRow[]
  listingId: string
  allowance: GuestAllowance | null
  ordered?: boolean
  autoStart?: boolean
  onStart?: (size: number) => void
  onDone?: (known: number) => void
}) {
  const { day, remaining } = useDailyCards(allowance)
  const [round, setRound] = useState<Round | null>(null)
  const current = useRef<Round | null>(null)
  const pending = useRef(false)
  const [claiming, setClaiming] = useState(false)
  const active = round?.day === day ? round : null

  function update(next: Round | null) {
    current.current = next
    setRound(next)
  }

  function start() {
    const drawn = allowance ? allowance.draw(rows, listingId)
      : ordered ? rows.slice(0, TRIAL_SIZE) : drawTrial(rows)
    if (!drawn.length) return
    const queue = drawn.map(r => ({ ...r, retry: false }))
    update({ day, queue, total: queue.length, index: 0, revealed: false, known: 0 })
    onStart?.(queue.length)
  }

  useEffect(() => {
    if (autoStart && rows.length >= 3 && current.current?.day !== day) start()
    // Once per day and pack, not on each rating. A new listing or account remounts this hook.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStart, day, rows.length >= 3])

  const index = active?.index ?? 0
  const card = active?.queue[index]
  const revealed = !!active?.revealed
  const done = !!active && !card
  const exhausted = !remaining && !claiming && !revealed && !card?.retry && !done
  const retriesDue = exhausted && !!active?.queue.some(c => c.retry)
  const blocked = exhausted && !retriesDue

  // A second tab can spend the last slot while this tab is between cards.
  // Discard only unseen cards, leaving all of this round's free retries in place.
  useEffect(() => {
    if (!retriesDue || !active || active !== current.current || pending.current) return
    const queue = active.queue.filter((c, i) => i < index || c.retry)
    update({ ...active, queue, total: index })
  }, [retriesDue, active, index])

  async function reveal() {
    if (!active || !card || active !== current.current || revealed || pending.current) return
    if (!card.retry && !remaining) return
    pending.current = true
    setClaiming(true)
    try {
      if (!card.retry && allowance && !await allowance.claim(listingId, day)) return
      if (active === current.current) update({ ...active, revealed: true })
    } finally {
      pending.current = false
      setClaiming(false)
    }
  }

  function answer(knew: boolean) {
    if (!active || !card || active !== current.current || !revealed) return
    const known = active.known + Number(knew && !card.retry)
    let queue = active.queue
    if (!knew && !card.retry) queue = [...queue, { ...card, retry: true }]
    // Another tab may have spent the last slot. Still finish this round's retries.
    if (!remaining && !card.retry) queue = queue.filter((c, i) => i <= index || c.retry)
    const total = !card.retry && !remaining ? index + 1 : active.total
    update({ ...active, queue, total, index: index + 1, revealed: false, known })
    if (index + 1 >= queue.length) onDone?.(known)
  }

  const total = active?.total ?? 0
  const step = card?.retry ? index - total + 1 : Math.min(index + 1, total)
  const steps = active && card?.retry ? active.queue.length - total : total

  return { step, steps, start, close: () => update(null), reveal, answer, blocked, remaining,
    queue: active?.queue ?? null, card, index, total, revealed, known: active?.known ?? 0, done }
}
