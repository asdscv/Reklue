import { createContext } from 'react'
import type { StarterPack } from '@reklue/shared/lib/starter-decks'

// A one-time suggestion after login. No guest ratings or automatic subscriptions.
export const GuestSelection = createContext<{
  pack: StarterPack | null
  select: (pack: StarterPack | null) => void
}>({ pack: null, select: () => {} })
