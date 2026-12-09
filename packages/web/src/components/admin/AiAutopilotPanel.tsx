import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabase'

interface Route {
  purpose: 'text' | 'vision'; provider: string; model: string; fallbacks: string[]; pinned: boolean
  reason: string | null; previous_model: string | null; changed_at: string; checked_at: string | null
  price: { in: number; out: number } | null
}
interface LogRow { id: number; at: string; purpose: string; provider: string; from_model: string | null; to_model: string; actor: 'auto' | 'admin'; reason: string }
interface Candidate {
  purpose: 'text' | 'vision'; provider: string; model: string; reason: 'pricier' | 'unpriced' | 'cheaper'
  price: { in: number; out: number } | null; current_model: string | null; current_price: { in: number; out: number } | null
  status: 'pending' | 'approved' | 'rejected' | 'applied' | 'failed' | 'superseded'; first_seen: string; note: string | null
}
interface State {
  settings: { enabled: boolean; max_price_increase_pct: number }
  routes: Route[]; log: LogRow[]; candidates?: Candidate[]; unacknowledged: number
}

const box = 'bg-card rounded-xl border border-border p-4 sm:p-5'
const btn = 'px-3 py-1.5 text-xs rounded-lg border border-border hover:bg-accent cursor-pointer disabled:opacity-50'
/** micro-USD per million tokens → "$0.25" */
const usd = (micro: number) => `$${(micro / 1e6).toFixed(micro % 10000 === 0 ? 2 : 3)}`

/**
 * Which AI model each purpose runs on — chosen every day by the autopilot (mig 295) from the
 * provider's own list. Nothing here needs touching for that to happen; it exists to see what
 * moved and why, to stop it (off, or a pin), and to set how much dearer an automatic upgrade may be.
 */
export function AiAutopilotPanel() {
  const { t, i18n } = useTranslation('admin')
  const [state, setState] = useState<State | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [pct, setPct] = useState('')
  const stamp = (v: string | null) => (v ? new Date(v).toLocaleString(i18n.language) : '—')

  const [revision, setRevision] = useState(0)
  const load = () => setRevision((v) => v + 1)
  useEffect(() => {
    let active = true
    supabase.rpc('admin_ai_autopilot').then(({ data, error: e }) => {
      if (!active) return
      if (e) { setError(e.message); return }
      setError('')
      setState(data as State)
      setPct(String((data as State).settings.max_price_increase_pct))
    })
    return () => { active = false }
  }, [revision])

  const save = async (enabled: boolean) => {
    const n = Number(pct)
    if (!Number.isInteger(n) || n < 0 || n > 500) { setError(t('autopilot.invalidPct')); return }
    setBusy(true)
    const { error: e } = await supabase.rpc('admin_set_ai_autopilot', { p_enabled: enabled, p_max_price_increase_pct: n })
    setBusy(false)
    if (e) setError(e.message); else load()
  }
  /** Runs the daily check now (admin JWT → the function's admin door, mig 296) so an approval applies at once. */
  const runNow = async () => {
    const { error: e } = await supabase.functions.invoke('ai-model-watch', { body: {} })
    if (e) setError(e.message)
  }
  const decide = async (c: Candidate, approve: boolean) => {
    setBusy(true)
    const { error: e } = await supabase.rpc('admin_decide_ai_model_candidate', {
      p_purpose: c.purpose, p_provider: c.provider, p_model: c.model, p_approve: approve,
    })
    if (!e && approve) await runNow()
    setBusy(false)
    if (e) setError(e.message); else load()
  }
  const unpin = async (purpose: string) => {
    setBusy(true)
    const { error: e } = await supabase.rpc('admin_unpin_ai_model_route', { p_purpose: purpose })
    setBusy(false)
    if (e) setError(e.message); else load()
  }

  return (
    <section className={box} aria-labelledby="ai-autopilot-title" data-testid="ai-autopilot">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <h3 id="ai-autopilot-title" className="text-sm font-semibold text-foreground">{t('autopilot.title')}</h3>
          <p className="text-xs text-muted-foreground mt-0.5">{t('autopilot.subtitle')}</p>
        </div>
        {state && (
          <span className={`px-2 py-0.5 rounded text-xs ${state.settings.enabled ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning'}`}>
            {state.settings.enabled ? t('autopilot.on') : t('autopilot.off')}
          </span>
        )}
      </div>
      {error && <p role="alert" className="text-xs text-destructive mb-2">{error}</p>}
      {!state && !error && <p className="text-xs text-muted-foreground">{t('loading')}</p>}
      {state && (
        <div className="space-y-4">
          {state.routes.length === 0 && <p className="text-xs text-muted-foreground">{t('autopilot.noRoutes')}</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            {state.routes.map((r) => (
              <div key={r.purpose} className="rounded-lg border border-border p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">{t(`autopilot.purpose.${r.purpose}`)} · {r.provider}</span>
                  {r.pinned && <button type="button" className={btn} disabled={busy} onClick={() => unpin(r.purpose)}>{t('autopilot.unpin')}</button>}
                </div>
                <p className="font-mono font-semibold text-foreground mt-1 break-all">{r.model}{r.pinned && <span className="ml-1 text-xs text-warning">📌</span>}</p>
                {r.price && <p className="text-xs text-muted-foreground">{t('autopilot.price', { in: usd(r.price.in), out: usd(r.price.out) })}</p>}
                {r.fallbacks.length > 0 && <p className="text-xs text-muted-foreground mt-1 break-all">{t('autopilot.fallbacks')}: {r.fallbacks.join(' → ')}</p>}
                <p className="text-xs text-muted-foreground mt-1">{t('autopilot.changed', { date: stamp(r.changed_at) })} · {t('autopilot.checked', { date: stamp(r.checked_at) })}</p>
              </div>
            ))}
          </div>

          {(state.candidates ?? []).length > 0 && (
            <div data-testid="ai-autopilot-candidates">
              <h4 className="text-xs font-medium text-muted-foreground mb-1">{t('autopilot.requests')}</h4>
              <ul className="space-y-2">
                {(state.candidates ?? []).map((c) => (
                  <li key={`${c.purpose}-${c.model}`} className="rounded-lg border border-border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-muted-foreground">{t(`autopilot.purpose.${c.purpose}`)} · {c.provider} · {t(`autopilot.status.${c.status}`)}</span>
                      {(c.status === 'pending' || c.status === 'failed') && (
                        <span className="flex gap-1">
                          <button type="button" className={btn} disabled={busy || !c.price} onClick={() => decide(c, true)}>{t('autopilot.approve')}</button>
                          <button type="button" className={btn} disabled={busy} onClick={() => decide(c, false)}>{t('autopilot.reject')}</button>
                        </span>
                      )}
                    </div>
                    <p className="font-mono mt-1 break-all">{c.current_model ?? '?'} → <span className="font-semibold">{c.model}</span></p>
                    <p className="text-xs text-muted-foreground">
                      {c.price && c.current_price
                        ? t('autopilot.priceChange', { from: `${usd(c.current_price.in)}/${usd(c.current_price.out)}`, to: `${usd(c.price.in)}/${usd(c.price.out)}`,
                            pct: Math.round(((c.price.in * 0.75 + c.price.out * 0.25) / (c.current_price.in * 0.75 + c.current_price.out * 0.25) - 1) * 100) })
                        : t('autopilot.unpricedHint')}
                    </p>
                    {c.reason === 'cheaper' && <p className="text-xs text-muted-foreground">{t('autopilot.cheaperHint')}</p>}
                    {c.note && <p className="text-xs text-muted-foreground">{c.note}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1 text-xs text-muted-foreground">
              {t('autopilot.maxIncrease')}
              <input type="number" min={0} max={500} value={pct} onChange={(e) => setPct(e.target.value)}
                className="w-24 px-2 py-1.5 text-sm rounded-lg border border-border bg-muted text-foreground" />
            </label>
            <button type="button" className={btn} disabled={busy} onClick={() => save(state.settings.enabled)}>{t('autopilot.save')}</button>
            <button type="button" className={btn} disabled={busy} onClick={() => save(!state.settings.enabled)}>
              {state.settings.enabled ? t('autopilot.turnOff') : t('autopilot.turnOn')}
            </button>
            <span className="text-xs text-muted-foreground">{t('autopilot.maxIncreaseHint')}</span>
          </div>

          <div>
            <h4 className="text-xs font-medium text-muted-foreground mb-1">{t('autopilot.log')}</h4>
            {state.log.length === 0 ? <p className="text-xs text-muted-foreground">{t('autopilot.noLog')}</p> : (
              <ul className="space-y-1 text-xs">
                {state.log.slice(0, 10).map((l) => (
                  <li key={l.id} className="flex flex-wrap gap-x-2">
                    <span className="text-muted-foreground tabular-nums">{stamp(l.at)}</span>
                    <span>{t(`autopilot.purpose.${l.purpose}`, { defaultValue: l.purpose })}</span>
                    <span className="font-mono break-all">{l.from_model ? `${l.from_model} → ` : ''}{l.to_model}</span>
                    <span className="text-muted-foreground">({t(`autopilot.actor.${l.actor}`)}) {l.reason}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <p className="text-xs text-muted-foreground">{t('autopilot.unacknowledged', { count: state.unacknowledged })}</p>
        </div>
      )}
    </section>
  )
}
