// How a finished session felt, asked once on the celebration card (components/Recap.jsx). The
// answer is only recorded on the workout (`ptdEffort`) and shown back with a suggestion. It does
// not change what the app has you lift next: that is the progression rule's call
// (lib/progression.js), and it stays there.

export const SESSION_EFFORTS = ['easy', 'right', 'hard', 'max']

// The suggested change per answer, in kg and in lb (a plate pair, not a conversion).
const DELTA = {
  easy: { kg: 2.5, lb: 5 },
  right: { kg: 1.25, lb: 2.5 },
  hard: { kg: 0, lb: 0 },
  max: { kg: -2.5, lb: -5 },
}

export const cleanEffort = v => (SESSION_EFFORTS.includes(v) ? v : null)

/** The suggested change for an answer in the profile's unit: { delta, unit }, or null for none. */
export function effortSuggestion(effort, unit = 'kg') {
  const e = cleanEffort(effort)
  if (!e) return null
  const u = unit === 'lb' ? 'lb' : 'kg'
  return { delta: DELTA[e][u], unit: u }
}

/** Writes the answer onto a workout (a draft); a second tap on the same answer clears it. */
export function recordEffort(workout, effort) {
  if (!workout || typeof workout !== 'object') return false
  const e = cleanEffort(effort)
  if (!e || workout.ptdEffort === e) delete workout.ptdEffort
  else workout.ptdEffort = e
  return true
}
