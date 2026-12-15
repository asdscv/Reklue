// Deduplicate identical requests. For different filters, only the most recent
// request owns the displayed rows, error and busy indicator (including A → B → A).
export function latestRead() {
  let active: { key: string } | undefined
  return (...args: unknown[]) => {
    const key = JSON.stringify(args)
    if (active?.key === key) return null
    const request = { key }
    active = request
    return {
      current: () => active === request,
      finish: () => {
        if (active !== request) return false
        active = undefined
        return true
      },
    }
  }
}
