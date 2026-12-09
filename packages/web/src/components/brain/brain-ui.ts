import { Aperture, Compass, Heart, LayoutGrid, Layers, Lock, Repeat, Copy, Hash, Eye, Droplet, PlusCircle, Target, TrendingUp, type LucideIcon } from 'lucide-react'
import {
  INK_COLORS, maxRowsFor, mergeDocs, parseHistory, parseMeta, parseProgress, serializeHistory, serializeMeta, serializeProgress,
  type CellInk,
} from '@reklue/shared/lib/brain-games'
import type { BrainStorage } from '@reklue/shared/stores/brain-store'
import type { PlatformContext } from '@reklue/shared/hooks/useBrainRound'

/** The catalog names icons; web draws them with lucide (mobile uses the same names in Feather). */
export const BRAIN_ICONS: Record<string, LucideIcon> = {
  aperture: Aperture,
  grid: LayoutGrid,
  repeat: Repeat,
  copy: Copy,
  hash: Hash,
  eye: Eye,
  droplet: Droplet,
  'plus-circle': PlusCircle,
  'trending-up': TrendingUp,
  // The thinking games (2026-11-13): Set Match, Code Break, Make the Number, Maze Run.
  layers: Layers,
  lock: Lock,
  target: Target,
  compass: Compass,
  heart: Heart,
}

/** Ink colours for the colour-word game (shared with the app). */
export const INK = INK_COLORS

/**
 * A grid label's ink on the dark canvas (Odd One Out's colour noise, Number Hunt's second series):
 * told apart by brightness and hue, never red against green. Even on the light end of a game
 * canvas each is ≥ 4:1 (labels are ≥ 28px bold, where 3:1 is the bar); colour is never the only cue
 * that matters — the second series is also boxed.
 */
export const CELL_INK: Record<CellInk, string> = {
  neutral: '#F8FAFC',
  amber: '#FBBF24',
  cyan: '#67E8F9',
}

/**
 * The height a grid board may take in a round: the window less the round's header, score row,
 * bars, prompt and verdict line (≈330px), never below 360. BrainBoard sizes its cells from it.
 */
export function boardHeight(): number {
  return Math.max(360, (typeof window === 'undefined' ? 768 : window.innerHeight) - 330)
}

/** The row above a grid (badge, chip, waves, budget) with its margin: kept out of the cells' height. */
export const BOARD_STRIP_H = 44

function localBrainStorage(key: string, userId?: string): BrainStorage {
  const read = (k: string) => {
    try {
      return localStorage.getItem(k)
    } catch {
      return null
    }
  }
  const write = (k: string, raw: string) => {
    try {
      localStorage.setItem(k, raw)
    } catch {
      // Private mode or full storage: the session still plays, progress just is not kept.
    }
  }
  return {
    key,
    userId,
    load: () => read(key),
    save: (raw) => write(key, raw),
    loadHistory: () => read(`${key}:history`),
    saveHistory: (raw) => write(`${key}:history`, raw),
    loadMeta: () => read(`${key}:meta`),
    saveMeta: (raw) => write(`${key}:meta`, raw),
  }
}

export function brainStorageFor(userId: string): BrainStorage {
  return localBrainStorage(`reeeeecall-brain:${userId}`, userId)
}

/** Where a visitor without an account plays: this browser only, never synced. */
export const GUEST_BRAIN_KEY = 'reeeeecall-brain:guest'
export function guestBrainStorage(): BrainStorage {
  return { ...localBrainStorage(GUEST_BRAIN_KEY), deviceOnly: true }
}

/** True when this browser holds rounds a guest played. */
export function hasGuestBrain(): boolean {
  const g = guestBrainStorage()
  return parseProgress(g.load()).totalRounds > 0
}

/**
 * The guest signed in (or up): their device record joins the account's, game by game, the same
 * merge two devices get — so the levels reached before signing up are not lost. Runs before the
 * account's storage is hydrated; the account's cloud copy merges in after, as usual.
 * Returns whether anything was moved.
 */
export function adoptGuestBrain(userId: string): boolean {
  const guest = guestBrainStorage()
  const guestDocs = {
    progress: parseProgress(guest.load()),
    history: parseHistory(guest.loadHistory?.()),
    meta: parseMeta(guest.loadMeta?.()),
  }
  if (guestDocs.progress.totalRounds <= 0) return false
  const account = brainStorageFor(userId)
  const raw = account.load()
  const merged = raw
    ? mergeDocs(
        { progress: parseProgress(raw), history: parseHistory(account.loadHistory?.()), meta: parseMeta(account.loadMeta?.()) },
        guestDocs,
      )
    : guestDocs
  account.save(serializeProgress(merged.progress))
  account.saveHistory?.(serializeHistory(merged.history))
  account.saveMeta?.(serializeMeta(merged.meta))
  for (const k of [GUEST_BRAIN_KEY, `${GUEST_BRAIN_KEY}:history`, `${GUEST_BRAIN_KEY}:meta`]) {
    try {
      localStorage.removeItem(k)
    } catch {
      // Blocked storage: nothing was kept there either.
    }
  }
  return true
}

/** The account was deleted: its brain record leaves this browser too (the server row goes with the account). */
export function forgetBrainOnDevice(userId: string) {
  const key = `reeeeecall-brain:${userId}`
  for (const k of [key, `${key}:history`, `${key}:meta`]) {
    try {
      localStorage.removeItem(k)
    } catch {
      // Blocked storage: nothing was kept there either.
    }
  }
}

/** The game screen's background: the game's deep gradient. */
export function canvasBackground(theme: { canvasFrom: string; canvasTo: string }): string {
  return `radial-gradient(120% 80% at 50% 0%, ${theme.canvasTo} 0%, ${theme.canvasFrom} 70%)`
}

export function cardBackground(theme: { cardFrom: string; cardTo: string }): string {
  return `linear-gradient(135deg, ${theme.cardFrom} 0%, ${theme.cardTo} 100%)`
}

/**
 * The web's platform context.
 *
 * `maxRows`: the tallest grid that keeps 56px cells in the board's height, less the strip a tall
 * board carries above it (Flash Grid's «N칸» and waves) — so a portrait 5×7 board is only offered
 * where it fits without scrolling.
 */
export function webPlatform(_boardWidth: number, maxCols: number, maxRows = maxRowsFor(boardHeight() - BOARD_STRIP_H)): PlatformContext & { maxRows: number } {
  return { maxCols, maxRows }
}

/**
 * Whether the player is driving with the keyboard. Screens move focus to their main button only
 * then — on a touch screen, focus moved by script draws a ring the player never asked for.
 */
let keyboardMode = false
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => { if (e.key === 'Tab' || e.key.startsWith('Arrow') || e.key === 'Enter' || e.key === ' ') keyboardMode = true }, true)
  window.addEventListener('pointerdown', () => { keyboardMode = false }, true)
}

export function focusIfKeyboard(el: HTMLElement | null | undefined) {
  if (keyboardMode) el?.focus({ preventScroll: true })
}
