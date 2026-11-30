// The milestones of the PTD v2 Progress room: the day streak first reaching 3, 10, 50, 100 or 365
// days, and the 66-day habit figure first reached (lib/ptd-habit.js HABIT_DAYS). Each is shown
// once, as a sheet with a picture to share (components/progress/MilestoneSheet.jsx), and then
// remembered on the profile:
//   S.ptdMilestonesSeen   ['streak-3', 'streak-10', 'habit-66', ...]
// A member already past several when this first runs sees the highest one once; the lower ones
// are remembered with it, so a streak of 57 is one sheet, not four.
import { HABIT_DAYS } from './ptd-habit.js'

export const STREAK_MILESTONES = [3, 10, 50, 100, 365]
export const HABIT_MILESTONE = 'habit-' + HABIT_DAYS

const seenSet = seen => new Set(Array.isArray(seen) ? seen.filter(s => typeof s === 'string') : [])

/**
 * The milestone to show now, or null: { id, kind: 'streak' | 'habit', n, covers } where `covers`
 * are the ids to remember once it is shown. `streak` is the running day streak, `habitDays` the
 * active days of the 12-week grid (the 66-day figure).
 */
export function milestoneDue({ streak = 0, habitDays = 0, seen = [] } = {}) {
  const had = seenSet(seen)
  const reached = STREAK_MILESTONES.filter(n => streak >= n && !had.has('streak-' + n))
  if (reached.length) {
    const n = reached.at(-1)
    return { id: 'streak-' + n, kind: 'streak', n, covers: reached.map(m => 'streak-' + m) }
  }
  if (habitDays >= HABIT_DAYS && !had.has(HABIT_MILESTONE)) return { id: HABIT_MILESTONE, kind: 'habit', n: HABIT_DAYS, covers: [HABIT_MILESTONE] }
  return null
}

/** The seen list once `ids` were shown. */
export const seenAfter = (seen, ids) => [...seenSet([...(Array.isArray(seen) ? seen : []), ...ids])]

/** The row of marks under the big number: each milestone, filled once the streak reached it. */
export const milestoneMarks = streak => STREAK_MILESTONES.map(n => ({ n, on: streak >= n }))
