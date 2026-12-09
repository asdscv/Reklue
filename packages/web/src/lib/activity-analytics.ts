import { supabase } from './supabase'

export const ACTIVITY_FEATURES = ['flashcard', 'quiz', 'brain', 'ai_generate', 'learning', 'deck_created', 'content_read', 'visit'] as const
export type ActivityFeature = typeof ACTIVITY_FEATURES[number]
export type ActivitySort = 'last_active' | 'active_days' | 'events' | 'signup'

export interface ActivityFilters {
  start: string; end: string; timezone: string; include_internal: boolean
  feature: 'all' | ActivityFeature; search: string; sort: ActivitySort; offset: number; limit: number
}
export interface ActivityUserRow {
  id: string; display_name: string | null; created_at: string; role: string; user_status: string | null
  is_internal: boolean; source: string; last_active_at: string | null; last_learning_at: string | null
  active_days: number; events: number; visits: number; flashcard: number; cards_studied: number; quiz: number
  brain: number; ai_generate: number; learning: number; deck_created: number; content_read: number
}
export interface ActivityReport {
  start: string; end: string; timezone: string; include_internal: boolean
  summary: {
    active_users: number; learners: number; signups: number; activated: number; learning_events: number
    avg_active_days: number | null; total_users: number; dormant_30d: number
  }
  daily: { date: string; active_users: number; learners: number; signups: number }[]
  features: { feature: ActivityFeature; users: number; events: number; amount: number }[]
  funnel: {
    signed_up: number; made_deck: number; first_learning: number; returned_later: number
    learned_after_7d: number; checkout_started: number; paid: number; median_minutes_to_first_learning: number | null
  }
  sources: { source: string; signups: number; activated: number; returned: number; paid: number }[]
  landing_pages: { path: string; signups: number }[]
  cohorts: { week: string; size: number; retention: number[] }[]
  users_total: number
  users: ActivityUserRow[]
}
export interface UserActivity {
  profile: {
    id: string; display_name: string | null; created_at: string; role: string; user_status: string | null
    is_official: boolean; is_internal: boolean; source: string; attribution: Record<string, unknown> | null
  }
  totals: { feature: ActivityFeature; events: number; amount: number; first_at: string; last_at: string }[]
  active_days_90d: number
  daily_90d: { date: string; events: number; learning: number }[]
  timeline: { at: string; feature: ActivityFeature; detail: string | null; amount: number | null }[]
}

export async function fetchActivity(filters: ActivityFilters, signal?: AbortSignal): Promise<ActivityReport> {
  const query = supabase.rpc('admin_activity_report', { p_filters: filters })
  const { data, error } = await (signal ? query.abortSignal(signal) : query)
  if (error) throw error
  return data as ActivityReport
}

export async function fetchUserActivity(userId: string, timezone: string): Promise<UserActivity> {
  const { data, error } = await supabase.rpc('admin_user_activity', { p_user_id: userId, p_timezone: timezone, p_limit: 200 })
  if (error) throw error
  return data as UserActivity
}

/** Share of a whole as a whole-number percent; null when there is nothing to divide. */
export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null
}

/** 'search:google.com' → { kind: 'search', name: 'google.com' }. */
export function splitSource(source: string): { kind: string; name: string | null } {
  const at = source.indexOf(':')
  return at < 0 ? { kind: source, name: null } : { kind: source.slice(0, at), name: source.slice(at + 1) }
}

/** Whole days between a timestamp and now, or null when never. */
export function daysSince(value: string | null, now = Date.now()): number | null {
  if (!value) return null
  return Math.max(0, Math.floor((now - new Date(value).getTime()) / 86_400_000))
}
