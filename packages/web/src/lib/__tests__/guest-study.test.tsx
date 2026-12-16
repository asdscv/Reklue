import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createGuestAllowance } from '@reklue/shared/lib/guest-study'
import { TrialStudy } from '../../components/marketplace/TrialStudy'
import { guestAllowance } from '../guest-study'

vi.mock('../../hooks/useTrackEvent', () => ({ useTrackEvent: () => vi.fn() }))

const rows = Array.from({ length: 30 }, (_, i) => ({ term: 'term-' + i, meaning: 'meaning-' + i }))
function draw(id: string, signedIn = false) {
  return render(<MemoryRouter><TrialStudy rows={rows} lang="ko" listingId={id} signedIn={signedIn} autoStart /></MemoryRouter>)
}

async function flip(known = true) {
  const reveal = screen.getByTestId('trial-reveal')
  await act(async () => {
    fireEvent.click(reveal)
    fireEvent.click(reveal)
  })
  fireEvent.click(screen.getByTestId(known ? 'trial-known' : 'trial-unknown'))
}

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 55))
})
afterEach(() => vi.useRealTimers())

describe('daily guest flashcards', () => {
  it('counts only first reveals across decks, keeps retries free and resets an open page at local midnight', async () => {
    const first = draw('a')
    expect(guestAllowance.snapshot()).toBe('2026-12-31/10')
    for (let i = 0; i < 4; i++) await flip()
    first.unmount()
    const reopened = draw('a')
    expect(screen.getByTestId('trial-card')).toHaveTextContent('term-4')
    reopened.unmount()
    const second = draw('b')
    for (let i = 0; i < 6; i++) await flip(i !== 1 && i !== 5)
    expect(guestAllowance.snapshot()).toBe('2026-12-31/0')
    expect(screen.getByTestId('trial-card')).toHaveTextContent('term-1')
    await flip(false)
    await flip()
    expect(screen.getByTestId('trial-done')).toHaveTextContent('6개 중 4개')
    expect(screen.getByTestId('trial-continue')).toHaveAttribute('href', '/auth/login?redirect=%2Fmarketplace%2Fb')
    expect(screen.queryByRole('button', { name: '다른 10개' })).toBeNull()
    second.unmount()
    draw('c')
    expect(screen.getByTestId('guest-limit')).toBeVisible()
    act(() => vi.advanceTimersByTime(5100))
    expect(guestAllowance.lastPackId()).toBeUndefined()
    expect(guestAllowance.snapshot()).toBe('2027-01-01/10')
    expect(screen.getByTestId('trial-card')).toHaveTextContent('term-10')
  })

  it('keeps missed cards available if another tab uses up the day between cards', async () => {
    draw('a')
    await flip(false)
    await act(async () => {
      for (let i = 0; i < 9; i++) await guestAllowance.claim('b', '2026-12-31')
    })
    expect(screen.getByTestId('trial-card')).toHaveTextContent('term-0')
    await flip()
    expect(screen.getByTestId('trial-done')).toHaveTextContent('1개 중 0개')
    expect(guestAllowance.snapshot()).toBe('2026-12-31/0')
  })

  it('does not charge members or interrupt their next round', async () => {
    for (let i = 0; i < 10; i++) await guestAllowance.claim('a', '2026-12-31')
    draw('a', true)
    for (let i = 0; i < 10; i++) await flip()
    fireEvent.click(screen.getByRole('button', { name: '다른 10개' }))
    expect(screen.getByTestId('trial-card')).toBeVisible()
    expect(guestAllowance.snapshot()).toBe('2026-12-31/0')
  })

  it('checks the latest allowance even if another tab spent the last slot and handles unavailable storage', async () => {
    let raw: string | null = null
    const make = () => createGuestAllowance({ read: () => raw, write: v => { raw = v }, listen: () => () => {} })
    const a = make(), b = make()
    for (let i = 0; i < 9; i++) await a.claim('x', '2026-12-31')
    expect(b.draw(rows, 'z')).toHaveLength(1)
    expect(await a.claim('y', '2026-12-31')).toBe(true)
    expect(await b.claim('z', '2026-12-31')).toBe(false)
    const unavailable = createGuestAllowance({ read: () => '{', write: () => { throw Error() }, listen: () => () => {} })
    expect(await unavailable.claim('x', '2026-12-31')).toBe(true)
    expect(unavailable.snapshot()).toBe('2026-12-31/9')
  })
})
