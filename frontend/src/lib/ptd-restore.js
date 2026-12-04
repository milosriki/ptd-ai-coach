// The streak restore of the PTD v2 Progress room, and the notice the day after a shield was used.
//
// THE RESTORE RULE. A streak of 3 days or more that ended because the member missed YESTERDAY
// with no shield left can be won back, today only: log three meals today and the missed day is
// covered, as if a shield had been there. It is never bought, it covers exactly that one missed
// day, it is offered only on the day after the break, and at most once in any 30 days. The member
// can say no ("Start a new streak instead"), and it is not offered again for that break.
//
// Saved on the profile, read back by every reader of the streak (lib/ptd-habit.js habitWalk, and
// the hand copy api/meal-reminder.js streakDay, which must change together with this):
//   S.ptdRestores         [{ day: 'YYYY-MM-DD' (the missed day), on: 'YYYY-MM-DD' (the day after) }]
//   S.ptdRestoreDeclined  'YYYY-MM-DD', the missed day the member chose not to restore
// An entry whose `on` is not the day after its `day` is not one this rule made and is ignored.
//
// Today's meal count comes from the food day the app already loads (lib/api.js memberFoodDay,
// its `meals`); without that answer the offer stands, but nothing is counted or completed.
import { habitDays, habitWalk } from './ptd-habit.js'

export const RESTORE_MEALS = 3
export const RESTORE_MIN_STREAK = 3
export const RESTORE_EVERY_DAYS = 30
const KEEP = 24

const DAY = 86400000
const ISO = /^\d{4}-\d{2}-\d{2}$/
const isDate = d => typeof d === 'string' && ISO.test(d)
const at = iso => Date.parse(iso + 'T12:00:00Z')
const shift = (iso, n) => new Date(at(iso) + n * DAY).toISOString().slice(0, 10)
const apart = (a, b) => Math.round(Math.abs(at(b) - at(a)) / DAY)
const NONE = Object.freeze({ kind: 'none' })

function cleanRestores(list) {
  const seen = new Set()
  const out = []
  for (const r of Array.isArray(list) ? list : []) {
    if (!r || typeof r !== 'object' || !isDate(r.day) || !isDate(r.on) || shift(r.day, 1) !== r.on || seen.has(r.day)) continue
    seen.add(r.day)
    out.push({ day: r.day, on: r.on })
  }
  return out
}

/** The restores saved on the profile that this rule made. */
export const restoresOf = S => cleanRestores(S?.ptdRestores)

/** The missed days a restore covered, for habitWalk's `restoredDays`. */
export const restoredDaysOf = S => restoresOf(S).map(r => r.day)

/** The list once `day` is restored `on` the day after: no double, newest 24 kept. */
export function withRestore(list, day, on) {
  return cleanRestores([...cleanRestores(list), { day, on }]).slice(-KEEP)
}

/**
 * Where the restore stands today:
 *   { kind: 'none' }
 *   { kind: 'offer', day, n, meals, ready }   day is the missed day (yesterday), n the streak it
 *       ended, meals today's meals (0 to 3, or null when the count is not known), ready at three
 *   { kind: 'restored', day, n }              the restore was completed today
 */
export function restoreState({ activeDays, flexWeekday = null, restores = [], declined = null, today, mealsToday = null }) {
  if (!isDate(today)) return NONE
  const yesterday = shift(today, -1)
  const list = cleanRestores(restores)
  const restored = list.map(r => r.day)
  // The walk up to yesterday, with yesterday left open: the streak and shields it began with.
  const before = habitWalk({ activeDays, flexWeekday, restoredDays: restored, today: yesterday })
  if (list.some(r => r.day === yesterday && r.on === today)) return { kind: 'restored', day: yesterday, n: before.streak }
  if (declined === yesterday) return NONE
  if (list.some(r => apart(r.on, today) < RESTORE_EVERY_DAYS)) return NONE
  if (before.todayDone || restored.includes(yesterday)) return NONE
  if (flexWeekday != null && new Date(at(yesterday)).getUTCDay() === flexWeekday) return NONE
  if (before.shields > 0 || before.streak < RESTORE_MIN_STREAK) return NONE
  const meals = Number.isFinite(mealsToday) ? Math.max(0, Math.min(RESTORE_MEALS, Math.floor(mealsToday))) : null
  return { kind: 'offer', day: yesterday, n: before.streak, meals, ready: meals === RESTORE_MEALS }
}

/** The day after a shield was used: { shields, streak } when yesterday was covered by one, else null. */
export function shieldCover(habit, today) {
  if (!habit || !isDate(today) || !Array.isArray(habit.shieldDays) || !habit.shieldDays.includes(shift(today, -1))) return null
  return { shields: habit.shields, streak: habit.streak }
}

/** Today's logged meals from the food day answer (memberFoodDay), or null when it does not say. */
export function todayMealCount(foodDay, today) {
  if (!foodDay || foodDay.linked === false || !Array.isArray(foodDay.meals)) return null
  if (foodDay.date && foodDay.date !== today) return null
  return foodDay.meals.length
}

/**
 * Called when a meal is saved: the member's restores with the missed day added once today's meals
 * reach three while a restore is on offer, or null when there is nothing to save. The Food room
 * calls it, so the restore completes at the third meal without the member opening Progress.
 */
export function restoreAfterMeal(S, foodDay, today) {
  const { activeDays } = habitDays(S || {}, {})
  const state = restoreState({
    activeDays, flexWeekday: Number.isInteger(S?.ptdFlexDay) ? S.ptdFlexDay : null,
    restores: restoresOf(S), declined: S?.ptdRestoreDeclined ?? null, today, mealsToday: todayMealCount(foodDay, today),
  })
  return state.kind === 'offer' && state.ready ? withRestore(restoresOf(S), state.day, today) : null
}
