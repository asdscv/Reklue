import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { BLOCK_REGISTRY } from '../index'
import { FaqBlock } from '../FaqBlock'
import { CtaBlock } from '../CtaBlock'
import { directBrainCtaUrl } from '../brain-cta-url'
import { vi } from 'vitest'

vi.mock('../../../../hooks/useTrackEvent', () => ({ useTrackEvent: () => () => {} }))

describe('faq block', () => {
  it('is registered and shows every question with its answer visible', () => {
    expect(BLOCK_REGISTRY.faq).toBe(FaqBlock)
    render(<FaqBlock props={{ title: '자주 묻는 질문', items: [
      { question: '숫자 야구는 몇 자리인가요?', answer: '처음에는 세 자리로 시작해요.' },
      { question: '', answer: '빈 질문은 빠져요.' },
      { question: '가입해야 하나요?', answer: '아니요, 바로 할 수 있어요.' },
    ] }} />)
    expect(screen.getByRole('heading', { name: '자주 묻는 질문' })).toBeTruthy()
    expect(screen.getByText('처음에는 세 자리로 시작해요.')).toBeTruthy()
    expect(screen.getByText('아니요, 바로 할 수 있어요.')).toBeTruthy()
    expect(screen.queryByText('빈 질문은 빠져요.')).toBeNull()
  })

  it('renders nothing without a usable item', () => {
    const { container } = render(<FaqBlock props={{ items: [{ question: ' ', answer: 'x' }] }} />)
    expect(container.innerHTML).toBe('')
  })
})

describe('brain CTA links skip the login page', () => {
  it('unwraps an old /auth/login?redirect=/brain/play/<game> CTA, keeping UTM', () => {
    expect(directBrainCtaUrl('/auth/login?redirect=%2Fbrain%2Fplay%2FcodeBreak&utm_source=blog&utm_campaign=x'))
      .toBe('/brain/play/codeBreak?utm_source=blog&utm_campaign=x')
    expect(directBrainCtaUrl('/auth/login?redirect=%2Fbrain')).toBe('/brain')
    expect(directBrainCtaUrl('/auth/login?utm_source=blog')).toBe('/auth/login?utm_source=blog')
    expect(directBrainCtaUrl('/auth/login?redirect=%2Fdecks')).toBe('/auth/login?redirect=%2Fdecks')
  })

  it('the article CTA button uses the direct game link', () => {
    render(<MemoryRouter><CtaBlock props={{ title: 't', description: 'd', buttonText: '시작', buttonUrl: '/auth/login?redirect=%2Fbrain%2Fplay%2Fschulte&utm_source=blog' }} /></MemoryRouter>)
    expect(screen.getByRole('link', { name: /시작/ }).getAttribute('href')).toBe('/brain/play/schulte?utm_source=blog')
  })
})
