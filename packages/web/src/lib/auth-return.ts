import { BRAIN_CONTENT_GUIDES, brainGuidePath } from '@reklue/shared/lib/brain-content'
import { isStarterPackId, isStarterPackPath, STARTER_PACKS_PATH } from './starter-paths'

const KEY = 'reeeeecall-brain-auth-return'
const EMAIL_KEY = 'reklue-starter-email-return'
const EMAIL_TTL_MS = 30 * 60_000
const allowed = new Set(['/brain/training', ...BRAIN_CONTENT_GUIDES.map((g) => brainGuidePath(g.id))])

function isStudyReturn(path: string) {
  return path === STARTER_PACKS_PATH || isStarterPackPath(path) ||
    (path.startsWith('/marketplace/') && isStarterPackId(path.slice('/marketplace/'.length)))
}

export function safeAuthReturn(raw: string | null): string | null {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return null
  try {
    const url = new URL(raw, 'https://auth-return.local')
    return url.origin === 'https://auth-return.local' &&
      (allowed.has(url.pathname) || isStudyReturn(url.pathname)) ? url.pathname + url.search : null
  } catch { return null }
}

export function rememberAuthReturn(raw: string | null, emailSignup = false): void {
  const safe = safeAuthReturn(raw)
  try {
    if (safe) sessionStorage.setItem(KEY, safe)
    else sessionStorage.removeItem(KEY)
  } catch { /* Sign-in still works when session storage is unavailable. */ }

  try {
    if (emailSignup && safe && isStudyReturn(safe)) {
      localStorage.setItem(EMAIL_KEY, JSON.stringify({ path: safe, expiresAt: Date.now() + EMAIL_TTL_MS }))
    } else {
      localStorage.removeItem(EMAIL_KEY)
    }
  } catch { /* The confirmation can still go to the dashboard. */ }
}

export function consumeAuthReturn(): string | null {
  let destination: string | null = null
  try {
    destination = safeAuthReturn(sessionStorage.getItem(KEY))
    sessionStorage.removeItem(KEY)
  } catch { /* The email link can open in a new tab. */ }

  try {
    const raw = localStorage.getItem(EMAIL_KEY)
    localStorage.removeItem(EMAIL_KEY)
    if (!destination && raw) {
      const saved = JSON.parse(raw) as { path?: unknown; expiresAt?: unknown }
      if (typeof saved.expiresAt === 'number' && saved.expiresAt > Date.now() &&
          typeof saved.path === 'string' && isStudyReturn(saved.path)) {
        destination = safeAuthReturn(saved.path)
      }
    }
  } catch { /* Fall through to the normal signed-in destination. */ }

  return destination
}
