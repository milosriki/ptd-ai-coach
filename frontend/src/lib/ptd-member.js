import { offlineBuild } from './build-caps.js'

// Both the managed mobile bundle and the member website use the same coaching journey.
export function ptdMember(config, user) {
  return !!user && ptdCoachApp(config)
}

export function ptdCoachApp(config) {
  return !offlineBuild() && (import.meta.env?.VITE_PTD_COACH === '1' ||
    config?.ptdMode === true || globalThis.location?.hostname === 'ptdcoach.ai')
}

export function offerMemberIntake(s) {
  if (s.active || s.coach?.intakeDeferred) return false
  if (s.coach?.intakeDraft) return true
  return !s.coach?.profile && !s.routines?.length && !s.workouts?.length
}

// The weekly slot the Coach's own settings sheet writes and the scheduler reads
// (api/coach/core/due.js): Sunday 18:00 in the member's zone.
export const DEFAULT_WEEKLY = { weekly: { day: 0, time: '18:00' } }

/** A member with nothing done yet. A profile alone does not make a member old: the quiz before
 *  sign-in writes one. Nothing logged, no routine and no review yet is new. */
export function newPtdMember(s) {
  return !s?.routines?.length && !s?.workouts?.length && !s?.coach?.lastReview
}

/** The coaching a new PTD member gets out of the box: the Coach on, the day reminder and the
 *  missed-session nudge on, weekly reviews on. A member's own choices are kept (a reminder already
 *  on; a cadence other than off). The bare string 'weekly' written before 2 Dec 2026 is repaired. */
export function applyPtdDefaults(s, tz = 'UTC', reminderDefaults = {}) {
  s.modules = { ...(s.modules || {}), seasonal: false, checkin: false, coach: true }
  if (!s.reminder?.on) {
    s.reminder = { ...(s.reminder || reminderDefaults), on: true, nudge: true, tz: s.reminder?.tz || tz }
  }
  const c = s.coach?.cadence
  if (!c || c === 'off' || c === 'weekly') {
    s.coach = { ...(s.coach || {}), cadence: { weekly: { ...DEFAULT_WEEKLY.weekly } } }
  }
  return s
}
