import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowRight, Loader2 } from 'lucide-react'
import { STARTER_ROUND_SIZE, starterPackLanguages, starterPackTitle, type StarterPack } from '@reklue/shared/lib/starter-decks'
import { fetchStarterPack, startStarterPack } from '@reklue/shared/stores/starter-decks'
import { ContentNav } from '../components/content/ContentNav'
import { SEOHead } from '../components/content/SEOHead'
import { TrialStudy, type TrialRow } from '../components/marketplace/TrialStudy'
import { StarterPackPicker } from '../components/onboarding/StarterPackPicker'
import { useAuthStore } from '../stores/auth-store'
import { useOnboardingStore } from '../stores/onboarding-store'
import { useTrackEvent } from '../hooks/useTrackEvent'
import { supabase } from '../lib/supabase'
import { isStarterPackId, starterPackPath, starterStudyPath, STARTER_PACKS_PATH } from '../lib/starter-paths'
import type { PublicListingPreview } from '../types/database'

function starterTrialRows(preview: PublicListingPreview): TrialRow[] {
  return preview.sample_fields.flatMap(({ field_values }) => {
    const { front, back, reading, example_front, example_back, alt, situation } = field_values
    if (typeof front !== 'string' || typeof back !== 'string' || !front.trim() || !back.trim()) return []
    return [{
      term: typeof reading === 'string' && reading && reading !== front ? front + '（' + reading + '）' : front,
      meaning: back,
      example: typeof example_front === 'string' ? example_front : typeof alt === 'string' ? alt : undefined,
      exampleNote: typeof example_back === 'string' ? example_back : typeof situation === 'string' ? situation : undefined,
    }]
  })
}

function PackSession({ listingId }: { listingId: string }) {
  const { t, i18n } = useTranslation('common')
  const userId = useAuthStore((s) => s.user?.id ?? null)
  const navigate = useNavigate()
  const trackEvent = useTrackEvent()
  const [result, setResult] = useState<{ pack: StarterPack | null; rows: TrialRow[] } | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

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

  const start = async (pack: StarterPack) => {
    if (!userId || busy) return
    setBusy(true)
    setFailed(false)
    try {
      const acquired = await startStarterPack(userId, pack)
      if (!acquired) {
        setFailed(true)
        return
      }
      trackEvent({ category: 'trial', action: 'starter_account_start', label: pack.id })
      const onboarding = useOnboardingStore.getState()
      if (!onboarding.hydrated || !onboarding.isCompleted) {
        await onboarding.completeStep('quick_start')
        await onboarding.skip()
      }
      navigate(starterStudyPath(acquired.deckId), { replace: true })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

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
          <button type="button" disabled={busy} onClick={() => void start(pack)}
            data-testid="start-account-pack"
            className="flex min-h-12 items-center gap-2 rounded-xl bg-brand px-5 font-semibold text-brand-foreground disabled:opacity-60">
            {busy ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : null}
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

export function StarterPacksPage() {
  const { t } = useTranslation('common')
  const userId = useAuthStore((s) => s.user?.id ?? null)
  const navigate = useNavigate()
  const { listingId } = useParams<{ listingId?: string }>()

  return (
    <div className="min-h-screen bg-background">
      <SEOHead title={t('starterPacks.title')} description={t('starterPacks.description')} noIndex />
      <ContentNav backTo={listingId ? STARTER_PACKS_PATH : userId ? '/dashboard' : '/landing'}
        backLabel={listingId ? t('starterPacks.title') : t('onboarding.back')} />
      <main className="mx-auto max-w-xl px-4 py-8 sm:py-12">
        {listingId ? <PackSession key={listingId + (userId ?? '')} listingId={listingId} /> : (
          <div className="space-y-6">
            <div>
              <h1 className="text-3xl font-bold text-foreground">{t('starterPacks.title')}</h1>
              <p className="mt-2 text-muted-foreground">{t('starterPacks.description')}</p>
            </div>
            <StarterPackPicker userId={userId} onPick={(pack) => navigate(starterPackPath(pack.id))} />
            {!userId && <Link className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-brand" to="/auth/login">
              {t('starterPacks.signIn')}<ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>}
          </div>
        )}
      </main>
    </div>
  )
}
