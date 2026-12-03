// The daily habit engine of the PTD v2 Progress room: the day streak with its shields, the weekly
// flex day, the 12-week grid, the 66-day habit figure and the twelve badges.
//
// Like the week streak (lib/streak.js) everything is read back from what was really logged and
// nothing of it is stored: the same days give the same streak on every device, and a meal logged
// for yesterday after the fact repairs yesterday without a special case.
//
// THE SHIELD RULE. Walk the days from the member's first active day to today:
//   - an active day (a workout or a logged meal) adds one to the streak; every 7th active day
//     earns a shield, and at most 2 are kept;
//   - the member starts with 2 shields on day one, before earning anything;
//   - a day gone by with nothing logged uses a shield when there is one: the streak carries on
//     (the day itself adds nothing). Without a shield the streak starts over at 0. A shield is
//     never bought;
//   - the weekly flex day (one weekday the member picks) with nothing logged neither uses a
//     shield nor breaks the streak;
//   - today, with nothing logged yet, is open: it neither counts nor breaks anything;
//   - a restored day (lib/ptd-restore.js: the day after a break, three meals logged won back the
//     missed day) is covered like the flex day: it neither uses a shield nor breaks the streak,
//     and adds nothing itself. With no restore saved the walk is the same as without the rule.

export const SHIELD_START = 2
export const SHIELD_MAX = 2
export const SHIELD_EVERY = 7
export const GRID_DAYS = 84
export const HABIT_DAYS = 66

const DAY = 86400000
const at = iso => Date.parse(iso + 'T12:00:00Z')
const isoOf = ms => new Date(ms).toISOString().slice(0, 10)
const ISO = /^\d{4}-\d{2}-\d{2}$/
const isCalendarISO = d => {
  if (typeof d !== 'string' || !ISO.test(d)) return false
  const year = Number(d.slice(0, 4))
  if (year < 2000 || year > 2100) return false
  const t = at(d)
  return Number.isFinite(t) && isoOf(t) === d
}
const clean = list => new Set([...(list || [])].filter(isCalendarISO))

/** Every calendar day from `from` to `to`, both included, as 'YYYY-MM-DD'. */
export function daysBetween(from, to) {
  if (!isCalendarISO(from) || !isCalendarISO(to)) return []
  const out = []
  for (let t = at(from), end = at(to); t <= end; t += DAY) out.push(isoOf(t))
  return out
}

/**
 * The day streak as of `today`.
 *   activeDays   the days with a workout or a logged meal ('YYYY-MM-DD', any iterable)
 *   flexWeekday  0 (Sunday) to 6, or null for none
 *   restoredDays the missed days a restore won back (lib/ptd-restore.js restoredDaysOf), covered
 * Answers { streak, best, shields, activeCount, todayDone, startedOn, shieldDays, flexDays,
 * restoredDays, toNextShield }: shieldDays, flexDays and restoredDays are the days in the running
 * streak a shield, the flex day or a restore covered; toNextShield is how many active days are
 * still needed for the next shield (0 when the bank is full). A member with nothing logged yet has
 * a streak of 0 and the 2 starting shields.
 */
export function habitWalk({ activeDays, flexWeekday = null, restoredDays = [], today }) {
  const active = clean(activeDays)
  const restored = clean(restoredDays)
  const past = [...active].filter(d => d <= today).sort()
  const base = { streak: 0, best: 0, shields: SHIELD_START, activeCount: 0, todayDone: false, startedOn: null, shieldDays: [], flexDays: [], restoredDays: [], toNextShield: SHIELD_EVERY }
  if (!past.length) return base
  let streak = 0, best = 0, shields = SHIELD_START, count = 0
  let shieldDays = [], flexDays = [], restoredRun = []
  for (const d of daysBetween(past[0], today)) {
    if (active.has(d)) {
      streak++; count++
      if (count % SHIELD_EVERY === 0 && shields < SHIELD_MAX) shields++
      best = Math.max(best, streak)
    } else if (d === today) {
      // open: nothing decided yet
    } else if (flexWeekday != null && new Date(at(d)).getUTCDay() === flexWeekday) {
      flexDays.push(d)
    } else if (restored.has(d) && streak > 0) {
      restoredRun.push(d)
    } else if (shields > 0 && streak > 0) {
      shields--; shieldDays.push(d)
    } else {
      streak = 0; shieldDays = []; flexDays = []; restoredRun = []
    }
  }
  return {
    streak, best, shields, activeCount: count, todayDone: active.has(today), startedOn: past[0], shieldDays, flexDays,
    restoredDays: restoredRun, toNextShield: shields >= SHIELD_MAX ? 0 : SHIELD_EVERY - (count % SHIELD_EVERY),
  }
}

/**
 * The 12-week grid: 84 days ending today, oldest first, each { date, level }:
 *   0 nothing   1 partial (a meal logged, under half the day's calories, no workout)
 *   2 logged    3 a peak day (a meal and a workout, or the protein target reached)
 *   4 covered by a shield
 * `days` maps a date to what is known of it: { workout, meal, kcal, targetKcal, protein, targetProtein }.
 * A day nothing is known of is 0; nothing here is ever filled in for a day without data.
 */
export function heatGrid({ days = {}, shieldDays = [], today }) {
  const shielded = clean(shieldDays)
  return daysBetween(isoOf(at(today) - (GRID_DAYS - 1) * DAY), today).map(date => {
    const d = days[date] || {}
    const proteinHit = d.targetProtein > 0 && d.protein >= d.targetProtein
    let level = 0
    if (shielded.has(date)) level = 4
    else if ((d.meal && d.workout) || proteinHit) level = 3
    else if (d.workout) level = 2
    else if (d.meal) level = d.targetKcal > 0 && d.kcal < d.targetKcal * 0.5 ? 1 : 2
    return { date, level }
  })
}

/** How far the habit is along the 66 days it takes to stick: a percentage, 98 at most. */
export function automaticity(activeDays) {
  const n = Math.max(0, Math.floor(Number(activeDays) || 0))
  return Math.min(98, Math.round(Math.min(HABIT_DAYS, n) / HABIT_DAYS * 100))
}

/** The active days of a grid: the ones that count towards the habit (logged or peak). A shielded day kept the run alive but was not done. */
export const gridActiveDays = cells => cells.filter(c => c.level === 2 || c.level === 3).length

// The twelve badges, in two stages: five a first week can reach, seven that take a habit. `test`
// reads only what the app really knows; a figure it does not have (undefined) leaves the badge
// locked rather than guessed.
export const BADGES = [
  { id: 'first-spark', stage: 1, title: 'First spark', sub: '3 days in a row', test: s => s.best >= 3 },
  { id: 'speed-logger', stage: 1, title: 'Speed logger', sub: '2 meals logged', test: s => s.mealsLogged >= 2 },
  { id: 'hydration', stage: 1, title: 'Hydration standard', sub: '1 litre of water in a day', test: s => s.bestWaterMl >= 1000 },
  { id: 'hotel-warrior', stage: 1, title: 'Hotel warrior', sub: 'First adapted workout', test: s => s.adaptedWorkouts >= 1 },
  { id: 'clean-precision', stage: 1, title: 'Clean precision', sub: '2 meals scored 8 or higher', test: s => s.highScoreMeals >= 2 },
  { id: 'locked-in', stage: 2, title: 'Locked in', sub: '10 days in a row', test: s => s.best >= 10 },
  { id: 'private-baseline', stage: 2, title: 'Private baseline', sub: 'First body check-in photo', test: s => s.bodyPhotos >= 1 },
  { id: 'iron-consistency', stage: 2, title: 'Iron consistency', sub: '4 weeks of training in a row', test: s => s.streakWeeks >= 4 },
  { id: 'younger-engine', stage: 2, title: 'Younger engine', sub: 'Fitness age under your real age', test: s => s.fitnessAge > 0 && s.age > 0 && s.fitnessAge < s.age },
  { id: 'fasting-discipline', stage: 2, title: 'Fasting discipline', sub: '5 fasts completed', test: s => s.fastsDone >= 5 },
  { id: 'monthly-standard', stage: 2, title: 'Monthly standard', sub: '30 days in a row', test: s => s.best >= 30 },
  { id: 'century-club', stage: 2, title: 'Century club', sub: '100 days in a row', test: s => s.best >= 100 },
]

/** Each badge with `unlocked`, from the figures in `stats`. */
export function badgesFor(stats = {}) {
  return BADGES.map(({ test, ...b }) => ({ ...b, unlocked: test(stats) === true }))
}

/** The badges unlocked now that `seen` (ids) does not hold yet, for one celebration each. */
export function newBadges(stats, seen = []) {
  const had = new Set(Array.isArray(seen) ? seen : [])
  return badgesFor(stats).filter(b => b.unlocked && !had.has(b.id))
}

/**
 * What is known of each day, for the walk and the grid: the workouts of the profile, the meal
 * days the nutrition service answered with (`fuelDays`: { [date]: { kcal, protein, target, logged } })
 * and the meal days remembered from earlier answers (`S.ptdFoodDays`, a list of dates: the service
 * only answers for the last two weeks, the grid shows twelve).
 * Answers { days, activeDays }: `days` in heatGrid's shape, `activeDays` for habitWalk.
 */
export function habitDays(S, fuelDays = {}) {
  const days = {}
  const day = d => (days[d] ||= {})
  for (const w of Array.isArray(S?.workouts) ? S.workouts : []) if (isCalendarISO(w?.d)) day(w.d).workout = true
  for (const d of Array.isArray(S?.ptdFoodDays) ? S.ptdFoodDays : []) if (isCalendarISO(d)) day(d).meal = true
  for (const [d, f] of Object.entries(fuelDays || {})) {
    if (!isCalendarISO(d) || !f) continue
    if (f.logged === false) {
      if (days[d]) {
        delete days[d].meal
        if (!days[d].workout) delete days[d]
      }
      continue
    }
    if (f.kcal == null && f.protein == null) continue
    Object.assign(day(d), { meal: true, kcal: Number(f.kcal) || 0, protein: Number(f.protein) || 0,
      targetKcal: Number(f.target?.kcal) || 0, targetProtein: Number(f.target?.protein) || 0 })
  }
  return { days, activeDays: Object.keys(days).filter(d => days[d].workout || days[d].meal) }
}

/** Enough remembered meal days to cover a full 365-day streak milestone with margin. */
export const FOOD_DAYS_LIMIT = 400

/** The meal days in `fuelDays` that `S.ptdFoodDays` does not hold yet, and the list once they are added (newest 400 kept). */
export function foodDaysToRemember(S, fuelDays = {}) {
  const had = new Set((Array.isArray(S?.ptdFoodDays) ? S.ptdFoodDays : []).filter(isCalendarISO))
  const candidates = Object.entries(fuelDays || {})
    .filter(([d, f]) => isCalendarISO(d) && f && f.logged !== false && (f.kcal != null || f.protein != null) && !had.has(d))
    .map(([d]) => d)
  const next = [...new Set([...had, ...candidates])].sort().slice(-FOOD_DAYS_LIMIT)
  const fresh = next.filter(d => !had.has(d))
  return { fresh, next }
}

/** Reconcile `S.ptdFoodDays` against authoritative `fuelDays`: add logged days and drop days explicitly marked `logged: false`. */
export function reconcileFoodDays(S, fuelDays = {}) {
  const prev = [...new Set((Array.isArray(S?.ptdFoodDays) ? S.ptdFoodDays : []).filter(isCalendarISO))].sort().slice(-FOOD_DAYS_LIMIT)
  const set = new Set(prev)
  const removed = []
  for (const [d, f] of Object.entries(fuelDays || {})) {
    if (!isCalendarISO(d) || !f) continue
    if (f.logged === false) {
      if (set.delete(d)) removed.push(d)
    } else if (f.kcal != null || f.protein != null) {
      set.add(d)
    }
  }
  const next = [...set].sort().slice(-FOOD_DAYS_LIMIT)
  const prevSet = new Set(prev)
  const fresh = next.filter(d => !prevSet.has(d))
  const changed = next.length !== prev.length || next.some((d, i) => d !== prev[i])
  return { changed, fresh, removed, next }
}

/** Drop a remembered meal day (for example after the member deletes that day's last meal). */
export function forgetFoodDay(S, day) {
  const prev = [...new Set((Array.isArray(S?.ptdFoodDays) ? S.ptdFoodDays : []).filter(isCalendarISO))].sort().slice(-FOOD_DAYS_LIMIT)
  if (!isCalendarISO(day) || !prev.includes(day)) return { changed: false, next: prev }
  return { changed: true, next: prev.filter(d => d !== day) }
}
