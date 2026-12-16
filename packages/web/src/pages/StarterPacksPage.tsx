import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { STARTER_ROUND_SIZE, starterPackLanguages, starterPackTitle, type StarterPack } from '@reklue/shared/lib/starter-decks'
import { fetchStarterPack } from '@reklue/shared/stores/starter-decks'
import { ContentNav } from '../components/content/ContentNav'
import { SEOHead } from '../components/content/SEOHead'
import { GuestFinish, GuestRound } from '../components/onboarding/GuestRound'
import { GuestPackPicker, GuestStep } from '../components/onboarding/GuestStart'
import { StarterPackPicker } from '../components/onboarding/StarterPackPicker'
import { useAuthStore } from '../stores/auth-store'
import { useStarterLaunch } from '../hooks/useStarterLaunch'
import { supabase } from '../lib/supabase'
import { isStarterPackId, STARTER_PACKS_PATH } from '../lib/starter-paths'
import { starterTrialRows, type TrialRow } from '@reklue/shared/lib/trial-study'
import { useDailyCards } from '@reklue/shared/hooks/useTrialRound'
import { guestAllowance } from '../lib/guest-study'
import type { PublicListingPreview } from '../types/database'

function PackSession({ listingId }: { listingId: string }) {
  const navigate = useNavigate()
  const exitPack = () => navigate(STARTER_PACKS_PATH, { replace: true })
  const { t } = useTranslation('common')
  const { userId, start, busyId, failed } = useStarterLaunch()
  const [result, setResult] = useState<{ pack: StarterPack | null; rows: TrialRow[] } | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    const load = async () => {
      const pack = isStarterPackId(listingId) ? await fetchStarterPack(listingId) : null
      if (!active) return
      if (!pack || userId) {
        setResult({ pack, rows: [] })
        return
      }
      const { data, error } = await supabase.rpc('get_public_listing_preview', { p_listing_id: pack.id })
      if (error) throw error
      if (active) setResult({ pack, rows: data ? starterTrialRows(data as PublicListingPreview) : [] })
    }
    void load().catch(() => { if (active) setLoadFailed(true) })
    return () => { active = false }
  }, [attempt, listingId, userId])

  const pack = result?.pack
  const languages = pack && starterPackLanguages(pack)
  if (!result || !pack || !languages || (!userId && result.rows.length < 3)) {
    const pending = !loadFailed && !result
    const content = pending ? (
      <div role="status"><Loader2 className="size-7 animate-spin text-brand" /><span className="sr-only">{t('starterPacks.loading')}</span></div>
    ) : (
      <div role="alert" className="space-y-4">
        <p>{t(loadFailed ? 'starterPacks.loadFailed' : 'starterPacks.empty')}</p>
        {loadFailed && <button type="button" onClick={() => { setLoadFailed(false); setAttempt(v => v + 1) }}
          className="guest-link">{t('starterPacks.retry')}</button>}
      </div>
    )
    return userId ? content : <GuestStep onBack={exitPack}><div className="guest-center">{content}</div></GuestStep>
  }
  if (!userId) return <GuestRound rows={result.rows} termLang={languages.learning} listingId={pack.id} onExit={exitPack} />
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">{starterPackTitle(pack, languages.explanation)}</h1>
        {pack.tags.includes('starter_pack') && pack.description && (
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground sm:text-base" lang={languages.explanation}>{pack.description}</p>
        )}
      </div>
      <button type="button" disabled={!!busyId} onClick={() => void start(pack)}
        data-testid="start-account-pack"
        className="flex min-h-12 items-center gap-2 rounded-xl bg-brand px-5 font-semibold text-brand-foreground disabled:opacity-60">
        {busyId ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : null}
        {t('starterPacks.tryCount', { count: Math.min(pack.card_count, STARTER_ROUND_SIZE) })}
      </button>
      {failed && <p role="alert" className="text-destructive">{t('onboarding.quickStart.failed')}</p>}
    </div>
  )
}

function StartPicker() {
  const { t } = useTranslation('common')
  const navigate = useNavigate()
  const { userId, start, busyId, failed } = useStarterLaunch()
  const { remaining } = useDailyCards(userId ? null : guestAllowance)
  if (!userId) {
    if (!remaining) return <GuestFinish onBack={() => navigate('/')} />
    const resumeId = guestAllowance.lastPackId()
    return <GuestPackPicker key={resumeId} resumeId={resumeId} remaining={remaining} onPick={start} />
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground">{t('starterPacks.title')}</h1>
        <p className="mt-2 text-muted-foreground">{t('starterPacks.description')}</p>
      </div>
      <StarterPackPicker userId={userId} busyId={busyId} onPick={start} />
      {failed && <p role="alert" className="text-sm text-destructive">{t('onboarding.quickStart.failed')}</p>}
    </div>
  )
}

export function StarterPacksPage() {
  const { t } = useTranslation('common')
  const userId = useAuthStore((s) => s.user?.id ?? null)
  const { listingId } = useParams<{ listingId?: string }>()

  return (
    <div className="min-h-screen bg-background">
      <SEOHead title={t('starterPacks.title')} description={t('starterPacks.description')} noIndex />
      {userId && <ContentNav backTo={listingId ? STARTER_PACKS_PATH : '/dashboard'}
        backLabel={listingId ? t('starterPacks.title') : t('onboarding.back')} />}
      <main className={userId ? 'mx-auto max-w-xl px-4 py-8 sm:py-12' : 'guest-space'}>
        {listingId ? <PackSession key={listingId + (userId ?? '')} listingId={listingId} /> : <StartPicker key={userId} />}
      </main>
    </div>
  )
}
