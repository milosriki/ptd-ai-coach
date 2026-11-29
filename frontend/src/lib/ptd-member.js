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
