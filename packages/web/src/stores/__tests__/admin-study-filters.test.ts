import { describe, expect, it, vi } from 'vitest'
import { useAdminStore } from '../admin-store'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('@reklue/shared/lib/supabase', () => ({ supabase: { rpc } }))

describe('study period selection', () => {
  it('retains the displayed period until the matching response arrives and ignores late data', async () => {
    let resolveWeek!: (value: unknown) => void
    rpc.mockImplementation((name, args) => {
      if (name !== 'admin_daily_study_activity') return { data: [], error: null }
      if (args.p_days === 7) return new Promise(resolve => { resolveWeek = resolve })
      return { data: [{ day: 'new' }], error: null }
    })
    useAdminStore.setState({ studyDays: 30 })
    const { fetchStudyActivity } = useAdminStore.getState()
    const week = fetchStudyActivity(7)
    await fetchStudyActivity(7)
    expect(rpc).toHaveBeenCalledTimes(4)
    expect(useAdminStore.getState()).toMatchObject({ studyDays: 30, studyLoading: true })
    await fetchStudyActivity(90)
    resolveWeek({ data: [{ day: 'old' }], error: null })
    await week
    expect(useAdminStore.getState()).toMatchObject({
      studyDays: 90, studyLoading: false, dailyActivity: [{ day: 'new' }],
    })
  })
})
