import { useEffect, useState } from 'react'
import type { LangCode } from '../lib/deck-audience'
import { starterLanguage, starterPackLanguages, type StarterPack, type StarterLanguageGroup, type StarterLanguages } from '../lib/starter-decks'
import { fetchStarterLanguages, fetchStarterPacks, fetchStarterPack } from './starter-decks'

export function useStarterPacks(locale: string, userId: string | null, active = true, resumeId?: string) {
  // Recheck the public catalog. A removed pack must never block the normal recommendation.
  const lastId = !userId && resumeId
  const [last, setLast] = useState<{ id: string; pack: StarterPack | null } | null>(null)
  useEffect(() => {
    if (!active || !lastId) return
    let current = true
    fetchStarterPack(lastId).then(
      pack => { if (current) setLast({ id: lastId, pack }) },
      () => { if (current) setLast({ id: lastId, pack: null }) },
    )
    return () => { current = false }
  }, [active, lastId])
  const resume = lastId && last?.id === lastId ? last.pack : null
  const resumePair = resume && starterPackLanguages(resume)

  const [stored, setStored] = useState<{ userId: string; languages: StarterLanguages | null } | null>(null)
  const [explanationChoice, setExplanation] = useState<LangCode | null>(null)
  const [learningChoice, setLearning] = useState<StarterLanguages | null>(null)
  const [result, setResult] = useState<{
    explanation: LangCode
    attempt: number
    groups: StarterLanguageGroup[]
    failed: boolean
  } | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const preferences = userId && stored?.userId === userId ? stored.languages : resumePair
  const waitingForPreferences = ((!!userId && stored?.userId !== userId) || (!!lastId && last?.id !== lastId)) && !explanationChoice
  const explanation = explanationChoice ?? preferences?.explanation ?? starterLanguage(locale) ?? 'en'

  useEffect(() => {
    if (!active || !userId) return
    let current = true
    fetchStarterLanguages(userId).then(
      (languages) => { if (current) setStored({ userId, languages }) },
      () => { if (current) setStored({ userId, languages: null }) },
    )
    return () => { current = false }
  }, [active, userId])

  useEffect(() => {
    if (!active || waitingForPreferences) return
    let current = true
    fetchStarterPacks(explanation).then(
      (groups) => { if (current) setResult({ explanation, attempt, groups, failed: false }) },
      () => { if (current) setResult({ explanation, attempt, groups: [], failed: true }) },
    )
    return () => { current = false }
  }, [active, attempt, explanation, waitingForPreferences])

  const current = result?.explanation === explanation && result.attempt === attempt ? result : null
  const groups = waitingForPreferences ? [] : current?.groups ?? []
  const preferred = learningChoice?.explanation === explanation ? learningChoice.learning
    : preferences?.explanation === explanation ? preferences.learning
    : null
  const selected = groups.find((group) => group.language === preferred) ?? groups[0]

  const continuing = !!resumePair && resumePair.explanation === explanation && resumePair.learning === selected?.language

  return {
    continuing,
    explanation,
    groups,
    selected,
    recommended: continuing ? resume : selected?.packs[0],
    expanded,
    toggleOptions: () => setExpanded((value) => !value),
    loading: waitingForPreferences || !current,
    failed: !waitingForPreferences && !!current?.failed,
    setExplanation,
    setLearning: (learning: LangCode) => setLearning({ explanation, learning }),
    retry: () => setAttempt((previous) => previous + 1),
  }
}

type ChoiceStep = 'suggestion' | 'explanation' | 'learning' | 'pack'

/** The default pack needs one tap. Only people changing it see the language choices. */
export function useGuestPackFlow(locale: string, resumeId?: string) {
  const picker = useStarterPacks(locale, null, true, resumeId)
  const [step, setStep] = useState<ChoiceStep>('suggestion')
  const skipLanguage = !picker.loading && picker.groups.length === 1
  const screen = step === 'learning' && skipLanguage ? 'pack' : step
  const back = () => {
    if (screen === 'suggestion') return false
    if (screen === 'pack' && !skipLanguage) setStep('learning')
    else if (screen === 'learning' || screen === 'pack') setStep('explanation')
    else setStep('suggestion')
    return true
  }
  return {
    ...picker, screen, back,
    change: () => setStep('explanation'),
    explainIn(language: LangCode) {
      picker.setExplanation(language)
      setStep('learning')
    },
    learn(language: LangCode) {
      picker.setLearning(language)
      setStep('pack')
    },
  }
}
