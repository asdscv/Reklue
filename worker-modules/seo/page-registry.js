export const PAGE_ROUTES = [
  {
    pattern: /^\/insight\/(.+)$/,
    handler: 'content-detail',
    extract: (match) => ({ slug: match[1] }),
  },
  {
    pattern: /^\/insight\/?$/,
    handler: 'content-list',
    extract: () => ({}),
  },
  {
    pattern: /^\/(?:landing)?\/?$/,
    handler: 'landing',
    extract: () => ({}),
  },
  {
    pattern: /^\/vocabulary(?:\/([a-z0-9-]+))?\/?$/,
    handler: 'vocabulary',
    extract: (match) => ({ slug: match[1] || null }),
  },
  {
    pattern: /^\/brain\/?$/,
    handler: 'brain',
    extract: () => ({ gameId: null }),
  },
  {
    pattern: /^\/brain\/play\/([A-Za-z]+)\/?$/,
    handler: 'brain',
    extract: (match) => ({ gameId: match[1] }),
  },
  {
    pattern: /^\/guide\/?$/,
    handler: 'guide',
    extract: () => ({}),
  },
  {
    pattern: /^\/d\/([^/]+)\/?$/,
    handler: 'listing',
    extract: (match) => ({ listingId: match[1] }),
  },
]

export function matchBotRoute(pathname) {
  for (const route of PAGE_ROUTES) {
    const match = pathname.match(route.pattern)
    if (match) {
      return {
        type: route.handler,
        params: route.extract(match),
      }
    }
  }
  return null
}
