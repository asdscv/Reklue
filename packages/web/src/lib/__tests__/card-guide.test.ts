import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useCardGuide } from '@reklue/shared/hooks/useCardGuide'

const storage = vi.hoisted(() => ({
  getItem: vi.fn((key: string) => localStorage.getItem(key)),
  setItem: vi.fn((key: string, value: string) => localStorage.setItem(key, value)),
}))
vi.mock('@reklue/shared/adapters', () => ({ getStorage: () => storage }))

const start = (id = 'learner') => renderHook((n: number) => useCardGuide(id, n), { initialProps: 0 })

describe('first-card guidance', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.clearAllMocks()
  })

  it('keeps the first hint if the learner leaves before giving a rating', async () => {
    const first = start()
    await waitFor(() => expect(first.result.current.visible).toBe(true))
    first.unmount()
    const retry = start()
    await waitFor(() => expect(retry.result.current.visible).toBe(true))
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it('retires the hint after the first rating, even on undo or replay', async () => {
    const { result, rerender, unmount } = start()
    await waitFor(() => expect(result.current.visible).toBe(true))
    rerender(1)
    expect(result.current).toMatchObject({ visible: false, celebrate: true })
    rerender(0)
    rerender(1)
    expect(result.current).toMatchObject({ visible: false, celebrate: false })
    unmount()
    const again = start()
    await act(async () => {})
    expect(again.result.current.visible).toBe(false)
    expect(storage.setItem).toHaveBeenCalledOnce()
  })

  it('lets me dismiss help and reopen it for just the current card', async () => {
    const { result, rerender } = start()
    await waitFor(() => expect(result.current.visible).toBe(true))
    act(() => result.current.toggle())
    expect(result.current.visible).toBe(false)
    expect(storage.setItem).toHaveBeenCalledOnce()
    rerender(4)
    act(() => result.current.toggle())
    expect(result.current.visible).toBe(true)
    rerender(5)
    expect(result.current).toMatchObject({ visible: false, celebrate: false })
  })

  it('keeps accounts and guest practice independent', async () => {
    const trial = start('trial')
    await waitFor(() => expect(trial.result.current.visible).toBe(true))
    trial.rerender(1)
    const first = start('A')
    await waitFor(() => expect(first.result.current.visible).toBe(true))
    first.rerender(1)
    const next = start('B')
    await waitFor(() => expect(next.result.current.visible).toBe(true))
  })

  it('can still guide the current lesson if local preferences are unavailable', async () => {
    storage.getItem.mockImplementationOnce(() => { throw Error('unavailable') })
    storage.setItem.mockImplementationOnce(() => { throw Error('unavailable') })
    const { result, rerender } = start()
    await waitFor(() => expect(result.current.visible).toBe(true))
    rerender(1)
    expect(result.current.visible).toBe(false)
  })
})
