import { GUEST_FIRST_GAME } from '@reklue/shared/lib/brain-games/game-count'

export const GUEST_GAME_PATH = '/brain/play/' + GUEST_FIRST_GAME
export const STARTER_PACKS_PATH = '/start'
const PACK_ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i

export function isStarterPackId(id: string) {
  return PACK_ID.test(id)
}

export function starterPackPath(id: string) {
  return `${STARTER_PACKS_PATH}/${id}`
}

export function isStarterPackPath(path: string) {
  return path.startsWith('/start/') && isStarterPackId(path.slice('/start/'.length))
}

export function starterStudyPath(deckId: string) {
  return `/decks/${deckId}/study?mode=srs&starter=1`
}
