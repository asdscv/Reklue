import { useEffect, useState } from 'react'
import type { LangCode } from '../lib/deck-audience'
import { starterLanguage, type StarterLanguageGroup, type StarterLanguages } from '../lib/starter-decks'
import { fetchStarterLanguages, fetchStarterPacks } from './starter-decks'

export function useStarterPacks(locale: string, userId: string | null, active = true) {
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

  const preferences = userId && stored?.userId === userId ? stored.languages : null
  const waitingForPreferences = !!userId && stored?.userId !== userId && !explanationChoice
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

  return {
    explanation,
    groups,
    selected,
    recommended: selected?.packs[0],
    expanded,
    toggleOptions: () => setExpanded((value) => !value),
    loading: waitingForPreferences || !current,
    failed: !waitingForPreferences && !!current?.failed,
    setExplanation,
    setLearning: (learning: LangCode) => setLearning({ explanation, learning }),
    retry: () => setAttempt((previous) => previous + 1),
  }
}
