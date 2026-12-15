import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { businessPeriods, summarize, type Engagement } from '../../../lib/business-summary'
import { analysisBundle, type BriefOptions } from '../../../lib/analysis-brief'
import { createReportHistory } from '../../../components/admin/report-history'
import { forecastReview } from '../../../lib/weekly-forecast'
import { BusinessForecast } from '../BusinessForecast'
import { BusinessGrowth } from '../BusinessGrowth'
import { MemoryRouter } from 'react-router-dom'
import { OverviewPulse } from '../OverviewPulse'
import { ChartDate } from '../ChartDate'
import { useChartDate } from '../useChartDate'

afterEach(cleanup)

const trend = Array.from({ length: 60 }, (_, i) => ({
  day: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10), dau: 3, wau: 10, mau: 35,
}))

function report() {
  const windows = businessPeriods(30, new Date('2026-03-02T15:00:00Z'))
  const base = summarize(windows, null, null, null)
  const flow = (current: number, lost: number, retained = 0) => ({
    current, previous: lost + retained, lost, existing: current - retained, newcomers: 0, retained,
  })
  function scope(direct: number, search: number, lost: number, retained = 0): Engagement {
    return {
      ...flow(direct + search, lost, retained), trend, from: null, today: 0, cohorts: [],
      frequency: [direct + search, 0, 0, 0],
      channels: [{ ...flow(direct, lost, retained), key: 'direct' }, { ...flow(search, 0), key: 'search' }],
    }
  }
  const broad = scope(10, 15, 2, 2)
  const core = scope(4, 7, 4)
  return { ...base, engagement: { broad, core, overlap: [{ key: 'direct', count: 2 }] } }
}

describe('AI analysis brief', () => {
  const options: BriefOptions = { objective: 'review', request: 'test', language: 'ko', daily: false, finance: false }
  function sample() {
    const data = report()
    const core = data.engagement.core
    const marker = 'private@example.invalid'
    core.channels[0] = Object.assign(core.channels[0], { email: marker })
    const finance = { active: 8, canceling: 0, pastDue: 2, mrr: 99999, paid30: 5, refunds: 1, note: marker }
    return { ...data, finance, email: marker, paid: 3, metrics: data.metrics.map((m, i) => ({
      ...m, current: [12, 25, 11][i], previous: [0, 4, 4][i],
    })) }
  }

  it('exports selected aggregates only and never expands user fields or unrequested financials', () => {
    const data = sample()
    for (const objective of ['review', 'retention', 'acquisition', 'forecast'] as const) {
      const result = analysisBundle([data], { ...options, objective })
      expect(JSON.stringify(result)).not.toMatch(/private@example|99999|email|"paid"|finance|last_60_closed_days/)
      expect(result.reports[0].signups.change_pct).toBeNull()
      expect(result.reports[0].core_share_pct.current).toBe(44)
    }
    const details = analysisBundle([data], { ...options, daily: true, finance: true })
    expect(details.reports[0].finance?.mrr).toBe(99999)
    expect(details.reports[0].last_60_closed_days?.core).toHaveLength(60)
    expect(JSON.stringify(details)).not.toContain('private@example')
  })

  it('preserves unknowns and rejects mismatched windows', () => {
    const data = summarize(businessPeriods(7, new Date('2026-03-02T15:00:00Z')), null, null, null)
    const result = analysisBundle([data], { ...options, objective: 'forecast' })
    expect(result.reports[0].core.delta).toBeNull()
    expect(result.reports[0].backtest).toBeNull()
    expect(result.reports[0].quality.missing_activity_detail).toBe(true)
    expect(() => analysisBundle([data, sample()], options)).toThrow()
  })
})

describe('business dashboard components', () => {
  it('only reuses fresh reports in the same admin layout, window and Korean reporting day', () => {
    const now = new Date('2026-03-02T14:59:59Z')
    const history = createReportHistory()
    const data = summarize(businessPeriods(30, now), null, null, null)
    history.remember(data)
    expect(history.read(30, now)).toBe(data)
    expect(createReportHistory().read(30, now)).toBeNull()
    expect(history.read(7, now)).toBeNull()
    expect(history.read(30, new Date('2026-03-02T15:00:00Z'))).toBeNull()
    history.remember({ ...data, asOf: '2026-03-02T14:59:29Z' })
    expect(history.read(30, now)).toBeNull()
    history.remember(data)
    history.clear()
    expect(history.read(30, now)).toBeNull()
  })

  it('uses the selected audience for both activity cards and drill-down links without a refetch', () => {
    const data = report()
    data.engagement.core.today = 6
    data.engagement.core.trend = trend.map(row => ({ ...row, dau: 2 }))
    const { container } = render(<MemoryRouter><OverviewPulse data={data} pending={false} refresh={() => {}} /></MemoryRouter>)
    const toggle = container.querySelectorAll('button[aria-pressed]')
    const link = () => screen.getByText('DAU').closest('a')!
    const first = link()
    expect(first.querySelector('strong')).toHaveTextContent('3')
    fireEvent.click(toggle[1])
    expect(link()).toBe(first)
    const activity = '/admin/business?days=30&tab=activity&scope=core'
    for (const key of ['dau', 'wau', 'mau']) {
      expect(screen.getByText(key.toUpperCase()).closest('a')).toHaveAttribute('href', activity + '&focus=' + key)
    }
    const bridge = container.querySelectorAll('a[href$="focus=mau"]')[1]
    expect(bridge).toHaveTextContent('+7')
    expect(bridge).toHaveTextContent('-4')
    expect(link().querySelector('strong')).toHaveTextContent('2')
  })
  it('changes the scenario base and audience together while retaining rates across sources', () => {
    const { container } = render(<BusinessGrowth data={report()} />)
    const select = screen.getByRole('combobox')
    const result = () => container.querySelector('[aria-live="polite"]')!.textContent
    for (const slider of screen.getAllByRole('slider')) fireEvent.change(slider, { target: { value: 100 } })
    expect(result()).toContain('11 → 27')
    fireEvent.change(select, { target: { value: 'direct' } })
    expect(result()).toContain('4 → 12')
    fireEvent.change(select, { target: { value: 'search' } })
    expect(result()).toContain('7 → 15')
    expect(screen.getAllByRole('slider')[1]).toBeDisabled()
    fireEvent.change(select, { target: { value: '' } })
    expect(result()).toContain('11 → 27')
  })
  it('opens the requested channel, rounds recovery up and keeps the inputs mounted', () => {
    const data = report()
    const direct = data.engagement.core.channels[0]!
    direct.previous = 7
    direct.lost = 7
    data.engagement.core.previous = 7
    data.engagement.core.lost = 7
    data.engagement.broad.previous = 10
    data.engagement.broad.lost = 8
    data.engagement.broad.channels[0]!.previous = 10
    data.engagement.broad.channels[0]!.lost = 8
    const { container, rerender } = render(<BusinessGrowth data={data} sourceKey="direct" />)
    const sliders = screen.getAllByRole('slider')
    // Four current learners, eleven candidates and three needed to reach seven.
    fireEvent.click(container.querySelector('[data-gv-recover]')!)
    for (const slider of sliders) expect(slider).toHaveValue('28')
    expect(container.querySelector('[aria-live="polite"]')).toHaveTextContent('4 → 7')
    fireEvent.click(container.querySelector('[data-gv-reset]')!)
    rerender(<BusinessGrowth data={data} sourceKey="search" />)
    expect(container.querySelector('[data-gv-recover]')).toBeNull()
    expect(screen.getAllByRole('slider')[0]).toBe(sliders[0])
    expect(sliders[0]).toHaveValue('10')
    rerender(<BusinessGrowth data={data} sourceKey="removed" />)
    expect(screen.getByRole('combobox')).toHaveValue('')
    expect(container.querySelector('[data-source-diagnosis]')).toHaveAttribute('data-source-diagnosis', '')
  })
  it('does not turn a missing overlap into a zero-conversion scenario', () => {
    render(<BusinessGrowth data={{ ...report(), engagement: null }} />)
    expect(screen.getByRole('status')).toBeVisible()
    expect(screen.queryByRole('slider')).toBeNull()
  })
  it('holds each test week out of the prediction, including the latest week', () => {
    const rising = trend.map((row, i) => ({ ...row, wau: i + 1 }))
    const s = forecastReview(rising)
    expect(s).toMatchObject({ count: 4, error: 14, baseline: 7, next: 53, verdict: 'previous' })
    const latest = rising.map((row, i) => i === 59 ? { ...row, wau: 99 } : row)
    expect(forecastReview(latest).history[0]?.predicted).toBe(s.history[0]?.predicted)
    const zero = rising.map(row => ({ ...row, wau: 0 }))
    expect(forecastReview(zero)).toMatchObject({ count: 0, next: null, error: null, verdict: 'waiting' })
    expect(forecastReview(trend).verdict).toBe('equal')
    const missing = trend.map((row, i) => i === 59 ? { ...row, wau: null } : row)
    expect(forecastReview(missing)).toMatchObject({ count: 3, next: null, verdict: 'waiting' })
  })
  it('shows forecast, actual and signed error in the same row', () => {
    render(<BusinessForecast trend={trend.map((r, i) => i === 59 ? { ...r, wau: 14 } : r)} />)
    const rows = within(screen.getByRole('table')).getAllByRole('row')
    expect(rows).toHaveLength(5)
    expect(within(rows[1]).getAllByRole('cell').slice(1).map(c => c.textContent)).toEqual(['10', '10', '14', '-4'])
  })
  it('preserves the selected day and focused control across periods', () => {
    function Sample({ length }: { length: number }) {
      const cursor = useChartDate(length)
      return <ChartDate cursor={cursor} label="Day" values={[trend.slice(-length)[cursor.index].day]} />
    }
    const { rerender } = render(<Sample length={30} />)
    const slider = screen.getByRole('slider', { name: 'Day' })
    slider.focus()
    fireEvent.change(slider, { target: { value: 28 } })
    rerender(<Sample length={7} />)
    expect(slider).toHaveFocus()
    expect(slider).toHaveValue('5')
    expect(slider).toHaveAttribute('aria-valuetext', trend[58].day)
    rerender(<Sample length={1} />)
    expect(slider).toHaveAttribute('aria-valuetext', trend[59].day)
  })
  it('keeps the chart date and the accessible readout in sync', () => {
    function Sample() {
      const cursor = useChartDate(trend.length)
      return <ChartDate cursor={cursor} label="Day" values={[trend[cursor.index].day]} />
    }
    render(<Sample />)
    const slider = screen.getByRole('slider', { name: 'Day' })
    expect(slider).toHaveAttribute('aria-valuetext', trend[59].day)
    fireEvent.change(slider, { target: { value: 0 } })
    expect(screen.getByText(trend[0].day)).toBeVisible()
    expect(slider).toHaveAttribute('aria-valuetext', trend[0].day)
  })
})
