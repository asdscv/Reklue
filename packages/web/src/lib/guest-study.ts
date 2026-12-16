import { createGuestAllowance } from '@reklue/shared/lib/guest-study'

const KEY = 'reklue.guest-study.v1'

export const guestAllowance = createGuestAllowance({
  read: () => localStorage.getItem(KEY),
  write: (raw) => localStorage.setItem(KEY, raw),
  listen(refresh) {
    window.addEventListener('storage', refresh)
    window.addEventListener('pageshow', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('pageshow', refresh)
      window.removeEventListener('focus', refresh)
    }
  },
  async lock(claim) {
    try {
      if (navigator.locks) return await navigator.locks.request(KEY, claim)
    } catch { /* Sandboxed browsers can deny access to Web Locks. */ }
    return claim()
  },
})
