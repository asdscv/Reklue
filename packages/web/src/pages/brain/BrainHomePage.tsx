import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { GuestStep } from '../../components/onboarding/GuestStart'
import { useTranslation } from 'react-i18next'
import { Settings, Play, Trophy, Clock, Shuffle, Sparkles, BookOpen, ArrowRight } from 'lucide-react'
import { formatCount } from '@reklue/shared/lib/format-number'
import {
  BRAIN_GAMES,
  GAME_THEMES,
  SESSION_MINUTES,
  TRAINING_THEME,
  courseStatus,
  createRng,
  displayLevel,
  gameHistory,
  gameProgress,
  plannedMinutes,
  randomSeed,
  weekProgress,
} from '@reklue/shared/lib/brain-games'
import { useTrainingLineup } from '@reklue/shared/hooks/useTrainingLineup'
import { useBrainStore } from '@reklue/shared/stores/brain-store'
import { BRAIN_ICONS, cardBackground } from '../../components/brain/brain-ui'
import { BrainSettingsDialog } from '../../components/brain/BrainSettingsDialog'
import { Sparkline } from '../../components/brain/RoundSummary'
import { WeekRing } from '../../components/brain/WeekRing'
import { TierBadge, TierBar } from '../../components/brain/TierBadge'
import { AchievementsGrid } from '../../components/brain/AchievementsGrid'
import { tierStanding } from '../../components/brain/tier-ui'
import { useBrainHydrated } from '../../components/brain/useBrainHydrated'
import { LearnLink } from '../../components/brain/LearnNudge'
import { useAuthStore } from '../../stores/auth-store'
import { useSEO } from '../../hooks/useSEO'
import { SEO } from '../../lib/seo-config'

/**
 * Guests can pick any game or switch to training. Members see training first. Progress is
 * shown as sessions this week and course steps, never as a streak or a "brain score".
 */
export function BrainHomePage() {
  const { t } = useTranslation('brain')
  const ready = useBrainHydrated()
  const navigate = useNavigate()
  const guest = useAuthStore((s) => !s.user && !s.loading)
  useSEO({ title: `${t('title')} | ${SEO.BRAND_NAME}`, description: t('seo.homeDescription'), canonicalUrl: `${SEO.SITE_URL}/brain` })
  const { plan: { focus, slots: plan }, progress, today, shuffle } = useTrainingLineup()
  const history = useBrainStore((s) => s.history)
  const meta = useBrainStore((s) => s.meta)
  const setSettings = useBrainStore((s) => s.setSettings)
  const [training, setTraining] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Keep the cards steady while browsing; draw a new order on the next visit.
  const [games] = useState(() => createRng(randomSeed()).shuffle(BRAIN_GAMES))
  const week = weekProgress(progress, today)
  const course = courseStatus(progress, today)
  const minutes = plannedMinutes(plan)

  const courseChip =
    course.phase === 'booster' && course.booster
      ? t('training.booster', { done: course.booster.done, total: course.booster.total })
      : course.phase === 'core'
        ? t('training.course', { done: course.coreDone, total: course.coreTotal })
        : course.nextBoosterOn
          ? t('training.boosterNext', { date: course.nextBoosterOn })
          : null
  const courseFrac = course.phase === 'booster' && course.booster ? course.booster.done / course.booster.total : course.phase === 'core' ? course.coreDone / course.coreTotal : 1

  if (!ready) return null
  const trainingCard = (
<section
        className="relative overflow-hidden rounded-3xl p-6 sm:p-7 text-white shadow-[0_20px_50px_-20px_rgba(49,46,129,0.6)]"
        style={{ background: cardBackground(TRAINING_THEME) }}
        data-testid="brain-training-card"
      >
        <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full opacity-40 blur-2xl" style={{ background: 'radial-gradient(circle, #A5B4FC 0%, transparent 65%)' }} />
        <div className="relative flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold uppercase tracking-wider text-white/75">{t('training.kicker')}</p>
            <h2 className="mt-1 text-3xl font-extrabold tracking-tight">{t('training.title')}</h2>
            <p className="mt-1 text-base text-white/85">{t('training.desc', { minutes, count: plan.length })}</p>
            <p className="mt-1 text-sm font-semibold text-white/75" data-testid="brain-training-focus">{t(`training.focus.${focus}`)}</p>
          </div>
          {!guest && <WeekRing done={week.done} goal={week.goal} size={88} label={t('training.week', { done: week.done, goal: week.goal })} />}
        </div>

        <ul className="relative mt-5 flex flex-wrap items-center gap-2" aria-label={t('training.lineup')} aria-live="polite">
          {plan.map((slot, i) => {
            const Icon = BRAIN_ICONS[BRAIN_GAMES.find((g) => g.id === slot.gameId)?.icon ?? '']
            return (
              <li key={i} className="flex items-center gap-2 min-w-0">
                <span className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ring-1 ring-white/30" style={{ background: cardBackground(GAME_THEMES[slot.gameId]) }} title={t(`games.${slot.gameId}.name`)}>
                  {Icon && <Icon className="w-5 h-5 text-white" aria-hidden="true" />}
                  <span className="sr-only">{t(`games.${slot.gameId}.name`)}</span>
                </span>
                {i < plan.length - 1 && <span className="w-3 h-0.5 rounded-full bg-white/40" aria-hidden="true" />}
              </li>
            )
          })}
        </ul>

        {/* Session length: a quick 5 minutes or the full 20 — remembered on this device. */}
        <div className="relative mt-5 flex flex-wrap items-center gap-3">
          <span id="brain-session-length" className="text-sm font-semibold text-white/85">{t('training.length')}</span>
          <div className="flex rounded-2xl bg-white/15 p-1" role="radiogroup" aria-labelledby="brain-session-length">
            {SESSION_MINUTES.map((m) => {
              const on = progress.settings.sessionMinutes === m
              return (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setSettings({ sessionMinutes: m })}
                  className={`min-h-11 min-w-20 px-4 rounded-xl text-base font-bold border-none cursor-pointer transition-colors ${on ? 'bg-white shadow' : 'bg-transparent text-white hover:bg-white/10'}`}
                  style={on ? { color: TRAINING_THEME.cardTo } : undefined}
                  data-testid={`brain-session-${m}`}
                >
                  {t('training.minutesShort', { value: m })}
                </button>
              )
            })}
          </div>
        </div>

        <div className="relative mt-5 grid gap-2 sm:grid-cols-2">
          <Link
            to="/brain/training"
            className="flex items-center justify-center gap-2 min-h-14 rounded-2xl bg-white px-3 text-center text-lg font-extrabold no-underline shadow-[0_10px_30px_rgba(0,0,0,0.25)] hover:scale-[1.01] active:scale-[0.99] transition-transform"
            style={{ color: TRAINING_THEME.cardTo }}
            data-testid="brain-training-start"
          >
            <Play className="w-5 h-5 shrink-0 fill-current" aria-hidden="true" />
            {t('training.start')}
          </Link>
          <button
            type="button"
            onClick={shuffle}
            disabled={!ready}
            className="flex items-center justify-center gap-2 min-h-14 rounded-2xl bg-white/10 px-3 text-base font-semibold text-white ring-1 ring-inset ring-white/25 enabled:cursor-pointer enabled:hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50"
            data-testid="brain-training-shuffle"
          >
            <Shuffle className="w-5 h-5 shrink-0" aria-hidden="true" />
            {t('training.shuffle')}
          </button>
        </div>

        <div className="relative mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          {!guest && courseChip && (
            <div>
              <p className="font-semibold text-white/90">{courseChip}</p>
              <div className="mt-1.5 h-2 rounded-full bg-white/20 overflow-hidden">
                <div className="h-full rounded-full bg-white" style={{ width: `${Math.max(4, courseFrac * 100)}%` }} />
              </div>
            </div>
          )}
          <p className="flex items-center gap-1.5 text-white/85 sm:justify-end">
            <Clock className="w-4 h-4" aria-hidden="true" />
            {progress.sessions.minutes > 0 ? t('training.minutes', { value: formatCount(progress.sessions.minutes) }) : t('training.dose')}
          </p>
        </div>
      </section>
  )
  if (guest) return (
    <main className="guest-space">
      <GuestStep key={String(training)} onBack={() => training ? setTraining(false) : navigate('/')}
        progress={<button type="button" className="ml-auto grid size-11 place-items-center rounded-full text-muted-foreground hover:bg-muted"
          data-testid="brain-settings" aria-label={t('home.settings')} onClick={() => setSettingsOpen(true)}><Settings className="size-5" /></button>}>
        {training ? <div className="my-auto py-5 guest-enter">{trainingCard}</div> : (
          <div className="my-auto py-4 guest-enter">
            <h1 className="guest-title text-center">{t('common:starterPacks.guest.pickGame')}</h1>
            <p className="mt-2 text-center text-sm text-muted-foreground">{t('common:starterPacks.guest.recordHint')}</p>
            <ul className="mt-7 grid grid-cols-2 gap-2.5">
              <li>
                <button type="button" onClick={() => setTraining(true)} data-testid="guest-training" className="guest-option guest-game">
                  <span style={{ background: cardBackground(TRAINING_THEME) }}><Clock className="size-5" /></span>
                  {t('training.title')}
                </button>
              </li>
              {BRAIN_GAMES.map(game => {
                const Icon = BRAIN_ICONS[game.icon]
                return <li key={game.id}>
                  <Link to={`/brain/play/${game.id}`} data-testid={`brain-game-${game.id}`} className="guest-option guest-game">
                    <span style={{ background: cardBackground(GAME_THEMES[game.id]) }}>{Icon && <Icon className="size-5" />}</span>
                    {t(`games.${game.id}.name`)}
                  </Link>
                </li>
              })}
            </ul>
          </div>
        )}
      </GuestStep>
      <BrainSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </main>
  )
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t('title')}</h1>
          <p className="text-base text-muted-foreground mt-1">{t('subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          aria-label={t('home.settings')}
          className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl text-muted-foreground hover:bg-accent border-none bg-transparent cursor-pointer"
          data-testid="brain-settings"
        >
          <Settings className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>

      {trainingCard}

      {/* Game → study: the warmed-up attention, spent on a few words. */}
      <section className="flex flex-col sm:flex-row sm:items-center gap-4 rounded-3xl border border-border bg-card p-5" data-testid="brain-learn-card">
        <span className="w-12 h-12 rounded-2xl bg-brand/10 text-brand flex items-center justify-center shrink-0" aria-hidden="true">
          <BookOpen className="w-6 h-6" />
        </span>
        <div className="flex-1 min-w-0">
          <h2 className="text-lg font-bold text-foreground">{t('nudge.card.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('nudge.card.body')}</p>
        </div>
        <LearnLink
          source="brain_home"
          className="inline-flex items-center justify-center gap-2 min-h-12 px-5 rounded-2xl bg-brand text-brand-foreground text-base font-bold border-none cursor-pointer no-underline hover:bg-brand-hover shrink-0 disabled:opacity-60"
        >
          {t('nudge.card.cta')}
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </LearnLink>
      </section>

      {/* Every game, in its own colours. */}
      <section className="space-y-3" aria-labelledby="brain-free-play">
        <div>
          <h2 id="brain-free-play" className="text-xl font-bold text-foreground">{t('home.freePlay')}</h2>
          <p className="text-base text-muted-foreground mt-0.5">{t('home.freePlayHint')}</p>
        </div>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {games.map((game) => {
            const Icon = BRAIN_ICONS[game.icon]
            const theme = GAME_THEMES[game.id]
            const p = gameProgress(progress, game.id)
            const standing = tierStanding(game.id, meta, progress)
            const played = p.rounds > 0 || standing.tier > 0
            // A placement left part-way (n = 0) has no level yet: shown like a game never played —
            // "new", no level and no tier bar — never its interim probe level. A tier earned stays.
            const placing = meta.sk[game.id]?.n === 0
            const fresh = !played || (placing && standing.tier === 0)
            const best = progress.bestRuns[game.id]
            const trend = gameHistory(history, game.id).map((h) => h.level)
            const levelLabel = t('home.level', { level: displayLevel(p.level).toFixed(1) })
            return (
              <li key={game.id}>
                <Link
                  to={`/brain/play/${game.id}`}
                  className="group relative flex flex-col h-full min-h-44 p-5 rounded-3xl text-white no-underline overflow-hidden shadow-[0_12px_30px_-14px_rgba(0,0,0,0.5)] hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.55)] transition-[transform,box-shadow] duration-200"
                  style={{ background: cardBackground(theme) }}
                  data-testid={`brain-game-${game.id}`}
                >
                  <div aria-hidden="true" className="pointer-events-none absolute -bottom-10 -right-6 opacity-[0.14] group-hover:opacity-20 transition-opacity">
                    {Icon && <Icon className="w-40 h-40" strokeWidth={1.25} />}
                  </div>
                  <div className="relative flex items-start justify-between gap-3">
                    <span className="w-12 h-12 rounded-2xl bg-white/20 ring-1 ring-white/25 flex items-center justify-center">
                      {Icon && <Icon className="w-6 h-6" aria-hidden="true" />}
                    </span>
                    {!fresh ? (
                      <TierBadge tier={standing.tier} size="sm" testId={`brain-tier-${game.id}`} />
                    ) : (
                      <span className="px-2.5 py-1 rounded-full text-sm font-bold bg-white text-slate-900">
                        <Sparkles className="inline w-3.5 h-3.5 mr-1 -mt-0.5" aria-hidden="true" />
                        {t('home.new')}
                      </span>
                    )}
                  </div>
                  <div className="relative mt-3 flex-1">
                    <p className="text-xl font-extrabold">{t(`games.${game.id}.name`)}</p>
                    <p className="mt-0.5 text-sm text-white/85 line-clamp-2">{t(`games.${game.id}.desc`)}</p>
                  </div>
                  <div className="relative mt-3 flex items-end justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      {/* The way to this game's next tier — its own ladder, never a total across games. */}
                      {!fresh && <TierBar standing={standing} fill="#FFFFFF" track="rgba(255,255,255,0.25)" height="h-1.5" />}
                      <p className="mt-1.5 text-sm text-white/85 flex flex-wrap items-center gap-x-1 gap-y-0.5">
                        {played && !placing && (
                          <>
                            <span className="font-semibold text-white tabular-nums" data-testid={`brain-level-${game.id}`}>{levelLabel}</span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span>{t(`skills.${game.skill}`)}</span>
                        {best ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 whitespace-nowrap">
                              <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                              {t('home.record', { value: formatCount(best) })}
                            </span>
                          </>
                        ) : null}
                      </p>
                    </div>
                    {trend.length >= 2 && (
                      <div className="w-24 shrink-0 opacity-90">
                        <Sparkline values={trend} color="#FFFFFF" height={36} />
                      </div>
                    )}
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      </section>

      <AchievementsGrid />

      <p className="text-base text-muted-foreground leading-relaxed">{t('home.howItWorks')}</p>

      <footer className="space-y-2 pb-4 text-sm text-muted-foreground">
        <p>{t('disclaimer')}</p>
        <p>{t('worry')}</p>
      </footer>

      <BrainSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  )
}
