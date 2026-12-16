import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { BlockRenderer } from '../BlockRenderer'
import type { ContentBlock } from '../../../types/content-blocks'

const track = vi.hoisted(() => vi.fn())
vi.mock('../../../hooks/useTrackEvent', () => ({ useTrackEvent: () => track }))
vi.mock('../../../hooks/useOfficialDeck', () => ({ useOfficialDeck: () => null }))

const cta: ContentBlock = { type: 'app_cta', props: { position: 'answer', campaign: 'english-practice' } }
const list: ContentBlock = { type: 'numbered_list', props: { items: [
  { heading: '**Abide**', description: 'We must abide by the rules.' },
  { heading: 'Choose', description: 'Choose a picture.' },
] } }

describe('inline practice', () => {
  it('checks one answer without leaving the article, then offers an attributed guest path', () => {
    render(<MemoryRouter><BlockRenderer blocks={[cta, list]} /></MemoryRouter>)
    expect(screen.getByText('We must ____ by the rules.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Choose' }))
    expect(screen.getByRole('status')).toHaveTextContent('quickCheck.answer')
    fireEvent.click(screen.getByRole('button', { name: 'Abide' }))
    expect(track).toHaveBeenCalledTimes(1)
    expect(track).toHaveBeenCalledWith({ category: 'content', action: 'quick_check_answer', value: 0 })
    const url = new URL(screen.getByRole('link').getAttribute('href')!, 'https://reklue.com')
    expect(url.pathname).toBe('/start')
    expect(url.searchParams.get('utm_campaign')).toBe('english-practice')
  })

  it('leaves a direct start link when the article has no distinct alternatives', () => {
    render(<MemoryRouter><BlockRenderer blocks={[cta]} /></MemoryRouter>)
    expect(screen.queryByRole('button')).toBeNull()
    expect(screen.getByRole('link')).toHaveAttribute('href', expect.stringMatching(/^\/start\?/))
  })
})
