/**
 * Older brain-guide articles stored their CTA as /auth/login?redirect=/brain/play/<game>. The games
 * no longer need an account, so unwrap those to the game itself, keeping the UTM parameters.
 * Mirrors worker-modules/seo/content-renderer.js directBrainCtaUrl (crawler HTML).
 */
export function directBrainCtaUrl(url: string): string {
  if (typeof url !== 'string' || !url.startsWith('/auth/login?')) return url
  const params = new URLSearchParams(url.slice('/auth/login?'.length))
  const redirect = params.get('redirect') || ''
  if (!/^\/brain(\/play\/[A-Za-z]+)?$/.test(redirect)) return url
  params.delete('redirect')
  const rest = params.toString()
  return rest ? `${redirect}?${rest}` : redirect
}
