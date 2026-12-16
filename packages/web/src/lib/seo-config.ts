import { SITE_URL } from '@reklue/shared/lib/site-url'
import { BRAND_NAME } from '@reklue/shared/lib/brand'

// Centralized SEO configuration — single source of truth
export const SEO = {
  SITE_URL,
  BRAND_NAME,
  TWITTER_HANDLE: '',
  DEFAULT_OG_IMAGE: `${SITE_URL}/og-image.png`,
  OG_IMAGE_WIDTH: 1200,
  OG_IMAGE_HEIGHT: 630,
  THEME_COLOR: '#2563eb',
  AUTHOR_NAME: BRAND_NAME,
  CONTACT_EMAIL: 'admin@reklue.com',
  DEFAULT_LOCALE: 'en',
  // SUPPORTED_LOCALES = every UI/served language. INDEXABLE_LOCALES = the subset
  // we emit SEO indexing signals for (hreflang, JSON-LD inLanguage). This MIRRORS
  // the worker's worker-modules/locale-policy.js (LOCALE_REGISTRY index flag) —
  // keep the two in sync; minor languages stay served but are not indexed.
  SUPPORTED_LOCALES: ['en', 'ko', 'zh', 'ja', 'vi', 'th', 'id', 'es'] as const,
  INDEXABLE_LOCALES: ['en', 'ko', 'ja', 'vi'] as const,
} as const

export { toOgLocale } from './locale-utils'
