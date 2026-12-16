import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isQuickRound, suggestRound, type RoundDeck } from '@reklue/shared/lib/quick-round'
import { STARTER_ROUND_SIZE } from '@reklue/shared/lib/starter-decks'
import { useQuickRound } from '@reklue/shared/stores/use-quick-round'

const db = vi.hoisted(() => ({
  from: vi.fn().mockReturnThis(),
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  single: vi.fn(),
  gte: vi.fn(),
}))
vi.mock('@reklue/shared/lib/supabase', () => ({ supabase: db }))

const shelf = [{ id: 'a' }, { id: 'b' }]
const fresh: RoundDeck = {
  deck_id: 'a', deck_name: 'A', new_cards: 3, review_cards: 0,
  learning_cards: 0, last_studied: '2026-08-01T12:00:00Z',
}
const due = { ...fresh, deck_id: 'b', deck_name: 'B', review_cards: 1, last_studied: null }

describe('home study suggestion', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    db.single.mockResolvedValue({ data: { daily_new_limit: 5 } })
    db.gte.mockResolvedValue({ count: 4 })
  })

  it('offers due reviews and learning steps before new cards without a budget lookup', () => {
    const step = { ...due, review_cards: 0, learning_cards: 1 }
    expect(suggestRound(shelf, [fresh, step])).toBe(step)
    const { result } = renderHook(() => useQuickRound('user', shelf, [fresh, due]))
    expect(result.current).toBe(due)
    expect(db.from).not.toHaveBeenCalled()
  })

  it('uses recent study first, shelf order for ties, and ignores removed or empty decks', () => {
    const second = { ...fresh, deck_id: 'b' }
    expect(suggestRound(shelf, [second, fresh])).toBe(fresh)
    expect(suggestRound(shelf, [{ ...fresh, last_studied: null }, second])).toBe(second)
    expect(suggestRound([{ id: 'a' }], [due, { ...fresh, new_cards: 0 }])).toBeNull()
  })

  it('checks remaining new cards for the signed-in learner and deck before offering a start', async () => {
    const { result, rerender } = renderHook((user?: string) => useQuickRound(user, shelf, [fresh]), {
      initialProps: 'learner' as string | undefined,
    })
    expect(result.current).toBeNull()
    await waitFor(() => expect(result.current).toBe(fresh))
    expect(db.eq).toHaveBeenCalledWith('user_id', 'learner')
    expect(db.eq).toHaveBeenCalledWith('deck_id', 'a')
    expect(db.eq).toHaveBeenCalledWith('prev_srs_status', 'new')
    expect(db.eq).toHaveBeenCalledWith('study_mode', 'srs')
    rerender(undefined)
    expect(result.current).toBeNull()
  })

  it.each([
    [0, 0], [5, 5], [5, 8], [5, null],
  ])('keeps manual setup for limit %s and count %s', async (limit, count) => {
    db.single.mockResolvedValueOnce({ data: { daily_new_limit: limit } })
    db.gte.mockResolvedValueOnce({ count })
    const { result } = renderHook(() => useQuickRound('learner', shelf, [fresh]))
    await act(async () => {})
    expect(db.gte).toHaveBeenCalled()
    expect(result.current).toBeNull()
  })

  it('does not apply a late eligibility response to the next account', async () => {
    let resolve!: (value: { count: number }) => void
    db.gte.mockReturnValueOnce(new Promise(r => { resolve = r })).mockResolvedValueOnce({ count: 5 })
    const { result, rerender } = renderHook((user) => useQuickRound(user, shelf, [fresh]), { initialProps: 'A' })
    await waitFor(() => expect(db.gte).toHaveBeenCalledOnce())
    rerender('B')
    await act(async () => { resolve({ count: 0 }) })
    expect(result.current).toBeNull()
  })

  it('keeps the regular rating flow for plan and unrestricted sessions', () => {
    const config = { mode: 'srs', maxCards: STARTER_ROUND_SIZE }
    expect(isQuickRound(config)).toBe(true)
    expect(isQuickRound({ ...config, fromGoalId: 'plan' })).toBe(false)
    expect(isQuickRound({ mode: 'srs' })).toBe(false)
    expect(isQuickRound({ ...config, mode: 'cramming' })).toBe(false)
  })
})
