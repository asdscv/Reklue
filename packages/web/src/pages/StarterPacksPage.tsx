import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Loader2 } from 'lucide-react'
import { STARTER_ROUND_SIZE, starterPackLanguages, starterPackTitle, type StarterPack } from '@reklue/shared/lib/starter-decks'
import { fetchStarterPack } from '@reklue/shared/stores/starter-decks'
import { ContentNav } from '../components/content/ContentNav'
import { SEOHead } from '../components/content/SEOHead'
import { TrialStudy, GuestLimit } from '../components/marketplace/TrialStudy'
import { StarterPackPicker } from '../components/onboarding/StarterPackPicker'
import { useAuthStore } from '../stores/auth-store'
import { useStarterLaunch } from '../hooks/useStarterLaunch'
import { supabase } from '../lib/supabase'
import { isStarterPackId, starterPackPath, STARTER_PACKS_PATH } from '../lib/starter-paths'
import { starterTrialRows, type TrialRow } from '@reklue/shared/lib/trial-study'
import { useDailyCards } from '@reklue/shared/hooks/useTrialRound'
import { guestAllowance } from '../lib/guest-study'
import type { PublicListingPreview } from '../types/database'

function PackSession({ listingId }: { listingId: string }) {
  const { t, i18n } = useTranslation('common')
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

  if (loadFailed) return (
    <div role="alert">
      <p className="text-destructive">{t('starterPacks.loadFailed')}</p>
      <button type="button" onClick={() => { setLoadFailed(false); setAttempt((value) => value + 1) }}
        className="min-h-11 font-medium text-brand underline">
        {t('starterPacks.retry')}
      </button>
    </div>
  )
  if (!result) return <p role="status" className="text-muted-foreground">{t('starterPacks.loading')}</p>
  const { pack, rows } = result
  const languages = pack && starterPackLanguages(pack)
  if (!pack || !languages || (!userId && rows.length < 3)) {
    return <p role="status" className="text-muted-foreground">{t('starterPacks.empty')}</p>
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-3xl font-bold text-foreground">{starterPackTitle(pack, languages.explanation)}</h1>
        {pack.tags.includes('starter_pack') && pack.description && (
          <p className="mt-2 text-muted-foreground" lang={languages.explanation}>{pack.description}</p>
        )}
      </div>
      {userId ? (
        <>
          <button type="button" disabled={!!busyId} onClick={() => void start(pack)}
            data-testid="start-account-pack"
            className="flex min-h-12 items-center gap-2 rounded-xl bg-brand px-5 font-semibold text-brand-foreground disabled:opacity-60">
            {busyId ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : null}
            {t('starterPacks.tryCount', { count: Math.min(pack.card_count, STARTER_ROUND_SIZE) })}
          </button>
          {failed && <p role="alert" className="text-destructive">{t('onboarding.quickStart.failed')}</p>}
        </>
      ) : (
        <TrialStudy rows={rows} lang={i18n.resolvedLanguage || i18n.language} termLang={languages.learning}
          listingId={pack.id} signedIn={false} autoStart continueTo={starterPackPath(pack.id)}
          ordered={pack.tags.includes('starter_pack')} />
      )}
    </div>
  )
}

function StartPicker() {
  const { t } = useTranslation('common')
  const { userId, start, busyId, failed } = useStarterLaunch()
  const { remaining } = useDailyCards(userId ? null : guestAllowance)
  if (!remaining) return <GuestLimit href={'/auth/login?redirect=' + encodeURIComponent(STARTER_PACKS_PATH)} />
  return <>
    <p className="mt-2 text-muted-foreground">{t('starterPacks.description')}</p>
    {!userId && <p className="text-sm font-semibold text-brand" data-testid="daily-remaining">
      {t('starterPacks.guest.remaining', { left: remaining })}
    </p>}
    <StarterPackPicker limit={remaining} userId={userId} busyId={busyId} onPick={start} />
    {failed && <p role="alert" className="text-sm text-destructive">{t('onboarding.quickStart.failed')}</p>}
    {!userId && <Link className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-brand"
      to={'/auth/login?redirect=' + encodeURIComponent(STARTER_PACKS_PATH)}>
      {t('starterPacks.signIn')}<ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Link>}
  </>
}

export function StarterPacksPage() {
  const { t } = useTranslation('common')
  const userId = useAuthStore((s) => s.user?.id ?? null)
  const { listingId } = useParams<{ listingId?: string }>()

  return (
    <div className="min-h-screen bg-background">
      <SEOHead title={t('starterPacks.title')} description={t('starterPacks.description')} noIndex />
      <ContentNav backTo={listingId ? STARTER_PACKS_PATH : userId ? '/dashboard' : '/landing'}
        backLabel={listingId ? t('starterPacks.title') : t('onboarding.back')} />
      <main className="mx-auto max-w-xl px-4 py-8 sm:py-12">
        {listingId ? <PackSession key={listingId + (userId ?? '')} listingId={listingId} /> : (
          <div className="space-y-6">
            <h1 className="text-3xl font-bold text-foreground">{t('starterPacks.title')}</h1>
            <StartPicker key={userId} />
          </div>
        )}
      </main>
    </div>
  )
}
