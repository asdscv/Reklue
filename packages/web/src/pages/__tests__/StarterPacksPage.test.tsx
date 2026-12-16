import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { guestAllowance } from '../../lib/guest-study'
import { fetchStarterLanguages, fetchStarterPack, fetchStarterPacks, startStarterPack } from '@reklue/shared/stores/starter-decks'
import { useAuthStore } from '../../stores/auth-store'
import { useOnboardingStore } from '../../stores/onboarding-store'
import { GuestWelcome } from '../../components/onboarding/GuestStart'
import { StarterPacksPage } from '../StarterPacksPage'

vi.mock('@reklue/shared/stores/starter-decks', () => ({
  fetchStarterPack: vi.fn(), fetchStarterLanguages: vi.fn(), fetchStarterPacks: vi.fn(), startStarterPack: vi.fn(),
}))
vi.mock('../../hooks/useTrackEvent', () => ({ useTrackEvent: () => vi.fn() }))

const first = { id: 'first', title: 'First', description: '', tags: ['starter_pack', 'source:ko', 'target:en'], card_count: 24, study_level: null }
const other = { ...first, id: 'other', title: 'Other' }

function Location() {
  const { pathname, search } = useLocation()
  return <p>{pathname + search}</p>
}
function draw() {
  render(<MemoryRouter initialEntries={['/start']}><Routes>
    <Route path="/start" element={<StarterPacksPage />} />
    <Route path="*" element={<Location />} />
  </Routes></MemoryRouter>)
}

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  useAuthStore.setState({ user: null })
  useOnboardingStore.setState({ isCompleted: true, hydrated: true })
  vi.mocked(fetchStarterLanguages).mockResolvedValue(null)
  vi.mocked(fetchStarterPacks).mockResolvedValue([{ language: 'ko', packs: [first, other] }])
})

describe('first study', () => {
  it('offers one recommendation and keeps alternatives accessible without creating a deck', async () => {
    draw()
    await screen.findByTestId('quick-start-deck-first')
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(screen.queryByTestId('quick-start-deck-other')).toBeNull()
    fireEvent.click(screen.getByTestId('guest-change'))
    expect(screen.queryByTestId('quick-start-deck-first')).toBeNull()
    fireEvent.click(screen.getByTestId('starter-explanation-en'))
    fireEvent.click(await screen.findByTestId('quick-start-deck-other'))
    expect(screen.getByText('/start/other')).toBeVisible()
    expect(startStarterPack).not.toHaveBeenCalled()
  })

  it('resumes the last pack and explanation language without adding it to an account', async () => {
    const previous = { ...other, tags: ['starter_pack', 'source:ja', 'target:ko'] }
    vi.mocked(fetchStarterPack).mockResolvedValue(previous)
    vi.mocked(fetchStarterPacks).mockResolvedValue([
      { language: 'en', packs: [{ ...first, tags: ['source:en', 'target:ko'] }] },
      { language: 'ja', packs: [previous] },
    ])
    await guestAllowance.claim(previous.id, guestAllowance.snapshot().split('/')[0])
    draw()
    await screen.findByTestId('quick-start-deck-other')
    expect(fetchStarterPacks).toHaveBeenCalledWith('ko')
    expect(guestAllowance.snapshot()).toMatch(/\/9$/)
    expect(startStarterPack).not.toHaveBeenCalled()
  })

  it('keeps the regular recommendation available if the last pack is no longer public', async () => {
    vi.mocked(fetchStarterPack).mockResolvedValue(null)
    await guestAllowance.claim('unavailable', guestAllowance.snapshot().split('/')[0])
    draw()
    expect(await screen.findByTestId('quick-start-deck-first')).toBeVisible()
    expect(screen.queryByTestId('guest-games')).toBeNull()
  })

  it('shows the two activities on entry without opening the pack picker', () => {
    render(<MemoryRouter><GuestWelcome /></MemoryRouter>)
    expect(screen.getByTestId('guest-study')).toHaveAttribute('href', '/start')
    expect(screen.getByTestId('guest-games')).toHaveAttribute('href', '/brain/play/schulte')
    expect(fetchStarterPacks).not.toHaveBeenCalled()
  })

  it('uses the saved pair and launches the acquired deck directly after a successful retry', async () => {
    useAuthStore.setState({ user: { id: 'member' } as never })
    vi.mocked(fetchStarterLanguages).mockResolvedValue({ explanation: 'en', learning: 'ja' })
    const japanese = { ...other, tags: ['starter_pack', 'source:ja', 'target:en'] }
    vi.mocked(fetchStarterPacks).mockResolvedValue([{ language: 'ko', packs: [first] }, { language: 'ja', packs: [japanese] }])
    vi.mocked(startStarterPack).mockResolvedValueOnce(null).mockResolvedValueOnce({ deckId: 'my-deck', wasNew: true })
    draw()
    const button = await screen.findByTestId('quick-start-deck-other')
    expect(startStarterPack).not.toHaveBeenCalled()
    fireEvent.click(button)
    expect(await screen.findByRole('alert')).toBeVisible()
    fireEvent.click(button)
    expect(await screen.findByText('/decks/my-deck/study?mode=srs&starter=1')).toBeVisible()
    expect(startStarterPack).toHaveBeenCalledWith('member', japanese)
    expect(startStarterPack).toHaveBeenCalledTimes(2)
  })
})
