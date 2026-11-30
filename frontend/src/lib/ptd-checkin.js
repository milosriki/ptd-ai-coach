// The weekly nutrition check-in of the Progress room (components/progress/CheckInCard.jsx): what
// the member's calorie target should become, from the nutrition service's own estimate. Pure and
// deterministic: the same figures always give the same proposal, and nothing is proposed until
// there is enough data to stand on.

export const CHECKIN_STEP = 120   // the most a week's check-in moves the target, in kcal
export const CHECKIN_QUIET = 50   // a gap under this is "on track": nothing to change
export const MIN_KCAL = 1400

const n = v => (Number.isFinite(Number(v)) ? Number(v) : 0)

/**
 * The proposal.
 *   adaptive  { ready, recommendedKcal, recommendedProteinG, trendWeightKg, weeklyDeltaKg, note }
 *   targets   { kcal, protein_g, carbs_g, fat_g }
 * Answers null without targets; { ready: false } while the service has too little to go on; else
 * { ready: true, kind: 'up' | 'down' | 'hold', delta, kcal, protein_g, carbs_g, fat_g }, where the
 * new target moves at most CHECKIN_STEP towards the estimate, protein never drops, fat scales
 * with the target and carbs take the rest, so 4 x protein + 4 x carbs + 9 x fat is the target.
 */
export function checkInFor({ adaptive, targets } = {}) {
  const kcal = n(targets?.kcal)
  if (kcal <= 0) return null
  if (!adaptive || adaptive.ready !== true || n(adaptive.recommendedKcal) <= 0) return { ready: false }
  const gap = n(adaptive.recommendedKcal) - kcal
  let delta = Math.abs(gap) < CHECKIN_QUIET ? 0 : Math.sign(gap) * Math.min(CHECKIN_STEP, Math.round(Math.abs(gap) / 10) * 10)
  let next = Math.max(MIN_KCAL, kcal + delta)
  delta = next - kcal
  const protein = n(targets.protein_g), fat = n(targets.fat_g)
  if (!delta) return { ready: true, kind: 'hold', delta: 0, kcal, protein_g: protein, carbs_g: n(targets.carbs_g), fat_g: fat }
  const ratio = next / kcal
  const p = Math.max(protein, Math.round(protein * ratio))
  const f = Math.max(40, Math.round(fat * ratio))
  const c = Math.max(0, Math.round((next - 4 * p - 9 * f) / 4))
  // carbs are whole grams: let the target be exactly what the three add up to
  next = 4 * p + 4 * c + 9 * f
  return { ready: true, kind: next > kcal ? 'up' : next < kcal ? 'down' : 'hold', delta: next - kcal, kcal: next, protein_g: p, carbs_g: c, fat_g: f }
}

/** The Monday of the week `iso` falls in, as 'YYYY-MM-DD': one check-in per week. */
export function checkInWeek(iso) {
  const t = Date.parse(iso + 'T12:00:00Z')
  const back = (new Date(t).getUTCDay() + 6) % 7
  return new Date(t - back * 86400000).toISOString().slice(0, 10)
}

/** Whether this week's check-in was already applied (`applied` is S.ptdCheckIn: { week, kcal }). */
export const checkInDone = (applied, today) => !!applied && applied.week === checkInWeek(today)
