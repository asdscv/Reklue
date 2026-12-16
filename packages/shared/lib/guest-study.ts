import { dayDiff, localDayKey } from './brain-games/progress'
import { TRIAL_SIZE } from './trial-study'

// Only today's allowance and the day the rotation began. No answers or account identifiers.
interface Ledger { day: string; start: string; packs: string[] }
interface Storage {
  read(): string | null
  write(raw: string): void
  listen(refresh: () => void): () => void
  lock?(claim: () => boolean): Promise<boolean>
}

function parse(raw: string | null, day: string): Ledger {
  try {
    const data = raw && JSON.parse(raw)
    if (data && /^\d{4}-\d{2}-\d{2}$/.test(data.start) && Number.isFinite(dayDiff(data.start, day)) &&
      Array.isArray(data.packs) && data.packs.every((id: unknown) => typeof id === 'string')) {
      return { day, start: data.start, packs: data.day === day ? data.packs.slice(0, TRIAL_SIZE) : [] }
    }
  } catch { /* Ignore a broken local value. */ }
  return { day, start: day, packs: [] }
}

export function createGuestAllowance(storage: Storage) {
  const listeners = new Set<() => void>()
  let fallback: string | null = null
  function read() {
    let raw = fallback
    try { raw ??= storage.read() } catch { /* Storage may be disabled. */ }
    return parse(raw, localDayKey())
  }
  function refresh() {
    listeners.forEach((notify) => notify())
  }
  return {
    refresh,
    subscribe(notify: () => void) {
      listeners.add(notify)
      const stop = storage.listen(notify)
      return () => { listeners.delete(notify); stop() }
    },
    snapshot() {
      const { day, packs } = read()
      return day + '/' + (TRIAL_SIZE - packs.length)
    },
    lastPackId() {
      const { packs } = read()
      return packs.length < TRIAL_SIZE ? packs[packs.length - 1] : undefined
    },
    draw<T>(rows: readonly T[], listingId: string) {
      const { day, start, packs } = read()
      const offset = Math.max(0, dayDiff(start, day)) * TRIAL_SIZE + packs.filter(id => id === listingId).length
      const count = Math.min(rows.length, TRIAL_SIZE - packs.length)
      return Array.from({ length: count }, (_, i) => rows[(offset + i) % rows.length])
    },
    // Re-read inside the browser's cross-tab lock, never reserve a whole pack on open.
    async claim(listingId: string, day: string) {
      const claim = () => {
        const ledger = read()
        if (ledger.day !== day || ledger.packs.length >= TRIAL_SIZE) {
          refresh()
          return false
        }
        ledger.packs.push(listingId)
        const raw = JSON.stringify(ledger)
        try {
          storage.write(raw)
          fallback = storage.read() === raw ? null : raw
        } catch { fallback = raw }
        refresh()
        return true
      }
      return storage.lock ? storage.lock(claim) : claim()
    },
  }
}
export type GuestAllowance = ReturnType<typeof createGuestAllowance>
