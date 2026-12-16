import { useEffect, useRef, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ArrowRight, Check, ChevronRight, Gamepad2, Layers3, Loader2, Sparkles, SlidersHorizontal } from 'lucide-react'
import { BRAIN_GAME_COUNT } from '@reklue/shared/lib/brain-games/game-count'
import { PACK_LETTER, starterLanguageLabel, starterPackTitle, type StarterPack } from '@reklue/shared/lib/starter-decks'
import { SUPPORTED_LANGS } from '@reklue/shared/lib/deck-audience'
import { useGuestPackFlow } from '@reklue/shared/stores/use-starter-packs'
import { TRIAL_SIZE } from '@reklue/shared/lib/trial-study'
import { useDailyCards } from '@reklue/shared/hooks/useTrialRound'
import { guestAllowance } from '../../lib/guest-study'
import { GUEST_GAME_PATH, STARTER_PACKS_PATH } from '../../lib/starter-paths'
import './guest-focus.css'

export function GuestStep({ children, onBack, label, progress }: {
  children: ReactNode; onBack: () => void; label?: string; progress?: ReactNode
}) {
  const { t } = useTranslation('common')
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = root.current
    if (el) {
      el.focus({ preventScroll: true })
      if (window.scrollY) window.scrollTo(0, 0)
    }
  }, [])
  return <div ref={root} tabIndex={-1} className="guest-step outline-none" onKeyDown={e => {
    if (e.key === 'Escape') onBack()
  }}>
    <header className="flex min-h-16 items-center gap-4 sm:min-h-20">
      <button type="button" className="-ml-2 grid size-12 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted"
        onClick={onBack} data-testid="guest-back" aria-label={label ?? t('onboarding.back')}>
        <ArrowLeft className="size-6" />
      </button>
      {progress}
    </header>
    {children}
  </div>
}

export function PackArt({ letter }: { letter?: string }) {
  return <div className="guest-art" aria-hidden="true">
    <div className="guest-sheet guest-back-sheet" />
    <div className="guest-sheet guest-front-sheet">
      {letter ?? <img src="/brand/reklue-symbol-primary.svg" alt="" className="size-16" />}
    </div>
    {!letter && <div className="guest-puzzle"><i /><i /><i /><i /></div>}
    <Sparkles className="absolute -right-2 top-1 size-9 fill-amber-300 text-amber-300" />
    <span className="absolute -left-2 top-11 size-2.5 rounded-full bg-sky-300" />
  </div>
}

export function GuestWelcome() {
  const { t } = useTranslation('common')
  const { remaining } = useDailyCards(guestAllowance)
  const cards = !remaining ? t('starterPacks.guest.complete') : remaining === TRIAL_SIZE
    ? t('starterPacks.guest.daily') : t('starterPacks.guest.left', { left: remaining })
  return (
    <main className="guest-space" id="landing-main">
      <div className="guest-step">
        <header className="flex min-h-16 items-center justify-between gap-3 sm:min-h-20">
          <Link to="/landing" className="inline-flex min-h-11 items-center gap-1.5">
            <img src="/favicon.png" alt="" className="size-8" />
            <img src="/logo-text.png" alt="Reklue" className="h-6 dark:brightness-0 dark:invert" />
          </Link>
          <Link to="/auth/login" className="grid min-h-11 place-items-center text-sm font-semibold text-muted-foreground hover:text-brand">
            {t('starterPacks.signIn')}
          </Link>
        </header>
        <div className="guest-center guest-enter">
          <PackArt />
          <h1 className="guest-title">{t('starterPacks.guest.welcome')}</h1>
          <div className="mt-9 w-full space-y-3">
            <Link to={STARTER_PACKS_PATH} data-testid="guest-study" className="guest-option">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand/10 text-brand"><Layers3 /></span>
              <div className="min-w-0 flex-1"><p>{t('starterPacks.guest.words')}</p><small data-testid="daily-remaining">{cards}</small></div>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
            </Link>
            <Link to={GUEST_GAME_PATH} data-testid="guest-games" className="guest-option">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-violet-500/10 text-violet-700 dark:text-violet-300"><Gamepad2 /></span>
              <div className="min-w-0 flex-1"><p>{t('starterPacks.guest.brain')}</p><small>{t('starterPacks.guest.games', { total: BRAIN_GAME_COUNT })}</small></div>
              <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
            </Link>
          </div>
        </div>
        <Link to="/landing" className="grid min-h-11 place-items-center text-sm text-muted-foreground hover:text-brand">{t('starterPacks.guest.about')}</Link>
      </div>
    </main>
  )
}

function Option({ label, checked, onChoose, id }: { label: string; checked?: boolean; onChoose: () => void; id: string }) {
  return <button type="button" className="guest-option" onClick={onChoose} data-testid={id} aria-current={checked || undefined}>
    <span className="flex-1">{label}</span>
    {checked ? <Check className="size-5 shrink-0 text-brand" /> : <ChevronRight className="size-5 shrink-0 text-muted-foreground" />}
  </button>
}

export function GuestPackPicker({ remaining, onPick, resumeId }: {
  remaining: number; onPick: (pack: StarterPack) => void; resumeId?: string
}) {
  const { t, i18n } = useTranslation('common')
  const navigate = useNavigate()
  const locale = i18n.resolvedLanguage || i18n.language
  const picker = useGuestPackFlow(locale, resumeId)
  const { screen, selected, recommended, explanation } = picker
  const title = screen === 'learning' ? 'pickLanguage' : 'pickPack'
  return (
    <GuestStep key={screen} onBack={() => { if (!picker.back()) navigate('/') }}>
      {screen === 'explanation' ? (
        <div className="guest-center guest-enter">
          <h1 className="guest-title">{t('starterPacks.guest.pickExplanation')}</h1>
          <div className="mt-8 grid w-full grid-cols-1 gap-2 min-[410px]:grid-cols-2">
            {SUPPORTED_LANGS.map(language => <Option key={language} id={'starter-explanation-' + language}
              label={starterLanguageLabel(language, locale)} checked={explanation === language} onChoose={() => picker.explainIn(language)} />)}
          </div>
        </div>
      ) : picker.loading ? (
        <div role="status" className="guest-center"><Loader2 className="size-7 animate-spin text-brand" /><span className="sr-only">{t('starterPacks.loading')}</span></div>
      ) : picker.failed || !selected || !recommended ? (
        <div className="guest-center gap-5" role="alert">
          <p>{t(picker.failed ? 'starterPacks.loadFailed' : 'starterPacks.empty')}</p>
          {picker.failed && <button type="button" className="guest-primary" onClick={picker.retry}>{t('starterPacks.retry')}</button>}
          <button type="button" className="guest-link" onClick={picker.change}>{t('starterPacks.change')}</button>
        </div>
      ) : screen === 'suggestion' ? (
        <>
          <div className="guest-center guest-enter">
            <PackArt letter={PACK_LETTER[selected.language]} />
            <p className="mb-3 text-sm font-bold text-brand">{t(picker.continuing ? 'starterPacks.guest.resume' : 'starterPacks.guest.recommended')}</p>
            <h1 className="guest-title" lang={explanation}>{starterPackTitle(recommended, explanation)}</h1>
            <p className="mt-4 text-base text-muted-foreground">{t('starterPacks.pair', {
              learning: starterLanguageLabel(selected.language, locale), explanation: starterLanguageLabel(explanation, locale),
            })}</p>
          </div>
          <div className="guest-actions">
            <button type="button" data-testid={'quick-start-deck-' + recommended.id} onClick={() => onPick(recommended)} className="guest-primary">
              {t('starterPacks.tryCount', { count: Math.min(remaining, recommended.card_count) })}<ArrowRight className="size-5" />
            </button>
            <button type="button" className="guest-link" data-testid="guest-change" onClick={picker.change}>
              <SlidersHorizontal className="size-4" />{t('starterPacks.change')}
            </button>
          </div>
        </>
      ) : (
        <div className="guest-center guest-enter">
          <h1 className="guest-title">{t('starterPacks.guest.' + title)}</h1>
          <div className="mt-8 w-full space-y-2">
            {screen === 'learning' ? picker.groups.map(({ language }) => (
              <Option key={language} id={'starter-learning-' + language} label={starterLanguageLabel(language, locale)}
                onChoose={() => picker.learn(language)} checked={selected.language === language} />
            )) : selected.packs.map(pack => (
              <Option key={pack.id} id={'quick-start-deck-' + pack.id} label={starterPackTitle(pack, explanation)} onChoose={() => onPick(pack)} />
            ))}
          </div>
        </div>
      )}
    </GuestStep>
  )
}
