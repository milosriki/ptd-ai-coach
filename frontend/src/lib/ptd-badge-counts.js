// The two counters behind the badges "Clean precision" (2 meals scored 8 or higher) and "Fasting
// discipline" (5 fasts completed). The Progress room reads them as S.ptdHighScoreMeals and
// S.ptdFastsDone (components/progress/ProgressRoom.jsx, rules in lib/ptd-habit.js); the Food room
// writes them, at the two moments the thing counted really happens: a meal is saved, a fast is
// ended (views/FoodStudio.jsx).
//
// Both rules are pure: they take the profile as it stands and answer the fields to write, or null
// when there is nothing to count. Each thing is counted once:
//   - a meal by its id, which is remembered (S.ptdScoredMeals, the newest 200), so the same meal
//     handed in twice, or removed and brought back, is still one meal;
//   - a fast by its start: once it is ended the profile holds no running fast, so there is
//     nothing left to count a second time.
import { draftFromMeal, fastingState, healthScore } from './nutrition-studio.js'

/** The score a meal needs to count towards Clean precision. */
export const HIGH_SCORE = 8
const KEEP_IDS = 200
const countOf = n => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0)

/**
 * The 1 to 10 the Food room shows on a stored meal (the same reading its feed makes), or null for
 * a meal it does not score: one stored without rows, or with no sugar, salt or fibre measured.
 */
export function savedMealScore(meal) {
  if (!meal || !Array.isArray(meal.items) || !meal.items.length) return null
  return healthScore(draftFromMeal(meal).rows).score
}

/**
 * A meal that was just saved. Answers { ptdHighScoreMeals, ptdScoredMeals } when it scored 8 or
 * higher and was not counted before, else null. A meal that came back without an id cannot be
 * remembered; it is still counted, since a save hands its meal in once.
 */
export function countSavedMeal(S, meal) {
  const score = savedMealScore(meal)
  if (score == null || score < HIGH_SCORE) return null
  const seen = (Array.isArray(S?.ptdScoredMeals) ? S.ptdScoredMeals : []).map(String)
  const id = meal.id == null || meal.id === '' ? null : String(meal.id)
  if (id != null && seen.includes(id)) return null
  return { ptdHighScoreMeals: countOf(S?.ptdHighScoreMeals) + 1, ptdScoredMeals: (id != null ? [...seen, id] : seen).slice(-KEEP_IDS) }
}

/**
 * The fast in the profile (S.ptdFast) is about to be replaced by `next` at the moment `now`.
 * Answers { ptdFastsDone } when that ends a fast which had run its plan's hours: it was running,
 * it was past its target, and `next` is not the same fast any more (ended, or a new start). A
 * fast ended early, or a change of plan while the same fast runs on, answers null.
 */
export function countEndedFast(S, next, now) {
  const before = S?.ptdFast
  const was = fastingState(before, now)
  if (!was.running || !was.done) return null
  if ((Number(next?.startedAt) || 0) === (Number(before?.startedAt) || 0)) return null
  return { ptdFastsDone: countOf(S?.ptdFastsDone) + 1 }
}
