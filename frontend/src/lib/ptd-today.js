// The Today room's own rules (components/today/TodayRoom.jsx), pure so they can be tested:
// the greeting, the three atmospheres, the readiness scale, the three rings, the day-1 mission,
// the coach's two-sentence brief, the comeback card and the one-new-thing-per-stage cards.
// Nothing here invents a number: a figure the app does not have is left out.

/** The atmospheres Today can wear: two by day, one for the evening. */
export const FLAVORS = ['sky', 'apricot', 'teal']

/** The atmosphere shown: teal is the dark theme, the other two are the member's pick by day. */
export function flavorOf(theme, pick) {
  if (theme !== 'light') return 'teal'
  return pick === 'apricot' ? 'apricot' : 'sky'
}

/** The next atmosphere in the cycle, as the settings it takes: { theme, flavor }. */
export function nextFlavor(current) {
  const next = FLAVORS[(FLAVORS.indexOf(current) + 1) % FLAVORS.length] || 'sky'
  return next === 'teal' ? { theme: 'dark', flavor: null, id: next } : { theme: 'light', flavor: next, id: next }
}

/** 'morning' before noon, 'afternoon' before 18:00, 'evening' after. */
export function dayPart(hour) {
  const h = Number(hour)
  return h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'
}

// The readiness scale: the member drags 0 to 2. Under 0.65 is a recovery day, under 1.35 a steady
// one, above that primed. Each maps to the session length Sync plan asks for.
export const READINESS = [
  { id: 'recover', label: 'Recover', minutes: 20, tint: 'ice', advice: 'Keep it short and easy today. A 20 minute session still counts.' },
  { id: 'steady', label: 'Steady', minutes: 30, tint: 'gold', advice: 'A solid 30 minute session fits today.' },
  { id: 'primed', label: 'Primed', minutes: 45, tint: 'mint', advice: 'You are ready for the full 45 minute session.' },
]

export function readinessOf(value) {
  const v = Math.min(2, Math.max(0, Number(value) || 0))
  return READINESS[v < 0.65 ? 0 : v < 1.35 ? 1 : 2]
}

/** The slider's 0 to 2 as the percentage the Recovery ring draws: 30 to 100. */
export function readinessPercent(value) {
  const v = Math.min(2, Math.max(0, Number(value) || 0))
  return Math.round(30 + v * 35)
}

const clamp01 = n => Math.min(1, Math.max(0, n))

/**
 * The three rings. `fuel` is today's nutrition day ({ kcal, target: { kcal } }) or null when it is
 * not known; `tally` this week's { done, planned }; `readiness` the slider's value or null when
 * the member has not set it today. A ring without its figure has `known: false` and draws empty.
 */
export function ringsFor({ fuel = null, tally = {}, readiness = null } = {}) {
  const target = Number(fuel?.target?.kcal) || 0
  const eaten = fuel?.kcal != null ? Number(fuel.kcal) : null
  const fuelKnown = target > 0 && eaten != null
  const done = Math.max(0, Number(tally.done) || 0), planned = Math.max(0, Number(tally.planned) || 0)
  return [
    { id: 'fuel', known: fuelKnown, progress: fuelKnown ? clamp01(eaten / target) : 0,
      value: fuelKnown ? Math.max(0, Math.round(target - eaten)) : null, over: fuelKnown && eaten > target },
    { id: 'strength', known: planned > 0 || done > 0, progress: planned > 0 ? clamp01(done / planned) : done > 0 ? 1 : 0, done, planned },
    { id: 'recovery', known: readiness != null, progress: readiness != null ? readinessPercent(readiness) / 100 : 0,
      value: readiness != null ? readinessPercent(readiness) : null, level: readiness != null ? readinessOf(readiness).id : null },
  ]
}

/**
 * The day-1 mission: two first steps for a member who has logged nothing yet, a meal and a
 * session. `workouts` and `mealDays` are how many of each the profile holds; `started` is what
 * the profile remembers of the mission having begun (S.ptdMission, a date) or nothing.
 *   - it begins only for a member with no workout and no meal day (`start`: remember it now);
 *   - once begun it stays, each step ticked as it is done, until both are;
 *   - a member who already trains or already logs meals is never given it.
 * Answers { show, start, steps: [{ id, done, to }] }; `to` is the room the step is done in.
 */
export function firstMission({ workouts = 0, mealDays = 0, started = null } = {}) {
  const meal = Number(mealDays) > 0, session = Number(workouts) > 0
  const fresh = !meal && !session
  return {
    show: fresh || (!!started && !(meal && session)),
    start: fresh && !started,
    steps: [{ id: 'meal', done: meal, to: '/food' }, { id: 'session', done: session, to: '/plan' }],
  }
}

/**
 * The coach's brief: two plain sentences built from what is known, as keys and arguments for t()
 * (`[key, ...args]`), so the words live in the locale packs. The first is about food, the second
 * about training.
 */
export function briefFor({ fuel = null, session = null, restDay = false, done = false, active = false } = {}) {
  const target = Number(fuel?.target?.kcal) || 0
  const proteinTarget = Number(fuel?.target?.protein) || 0
  const protein = fuel?.protein != null ? Math.round(Number(fuel.protein)) : null
  let food
  if (fuel?.kcal == null) food = ['No meals logged yet today. A photo takes a few seconds.']
  else if (proteinTarget > 0 && protein != null && protein >= proteinTarget) food = ['Protein target reached for today. Nice work.']
  else if (proteinTarget > 0 && protein != null) food = ['{0} g of protein to go today.', String(Math.max(0, Math.round(proteinTarget - protein)))]
  else if (target > 0) food = ['{0} kcal left for today.', String(Math.max(0, Math.round(target - Number(fuel.kcal))))]
  else food = ['Your meals are logged for today.']
  let train
  if (active) train = ['Your session is running. Pick it up where you left it.']
  else if (done) train = ['Today\'s session is done. Recover well.']
  else if (restDay || !session) train = ['No session planned today. A walk or some stretching is plenty.']
  else train = ['{0} is up next when you are ready.', session]
  return [food, train]
}

const DAY = 86400000
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const dayNo = iso => Math.round(Date.parse(iso + 'T12:00:00Z') / DAY)
const isoDays = list => [...(list || [])].filter(d => typeof d === 'string' && ISO_DAY.test(d))

/**
 * How many full days have gone by with nothing logged since the member's last active day before
 * `today` ('YYYY-MM-DD'). `activeDays` are the days with a workout or a logged meal (habitDays in
 * lib/ptd-habit.js). Today itself never counts, it is still open. Null when there is no active
 * day before today: a member who has never been active is new, not quiet.
 */
export function quietDays(activeDays, today) {
  const before = isoDays(activeDays).filter(d => d < today).sort()
  if (!before.length) return null
  return dayNo(today) - dayNo(before[before.length - 1]) - 1
}

/** Three quiet days in a row is when Today says welcome back. */
export const COMEBACK_AFTER = 3

/**
 * The comeback card, shown in place of the day-1 mission when a member who was active before
 * opens Today after three or more quiet days. It goes away for the day as soon as a meal or a
 * workout is logged today, or when the member puts it away for today (`dismissed`, the day saved
 * in S.ptdComebackDismissed). Answers { show, quiet }.
 */
export function comebackFor({ activeDays = [], today, dismissed = null } = {}) {
  const quiet = quietDays(activeDays, today)
  const doneToday = isoDays(activeDays).includes(today)
  return { show: quiet != null && quiet >= COMEBACK_AFTER && !doneToday && dismissed !== today, quiet }
}

// One new thing per stage: on these days since the member committed, Today introduces one part
// of the app they may not have found yet. `to` is the route it opens.
export const STAGES = [
  { day: 7, text: 'Your first week is in. Your week in review is ready.', to: '/stats' },
  { day: 14, text: 'Two weeks. Try the fasting timer or a fridge photo.', to: '/food' },
  { day: 30, text: 'One month. Compare your progress photos.', to: '/progress-photos' },
  { day: 66, text: '66 days. This is a habit now.', to: '/stats' },
]

const localISO = ms => { const d = new Date(ms); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') }

/**
 * The stage card for `today`, or null. The days are counted from the commitment
 * (S.ptdCommitAt, a timestamp), or from the first active day when there is none. Only the latest
 * stage reached is ever offered, so a member who missed one sees the newest only; a stage listed
 * in `seen` (S.ptdStagesSeen) is never offered again. Answers { day, text, to, since }.
 */
export function stageFor({ commitAt = null, activeDays = [], today, seen = [] } = {}) {
  const start = Number.isFinite(commitAt) ? localISO(commitAt) : isoDays(activeDays).sort()[0]
  if (!start) return null
  const since = dayNo(today) - dayNo(start)
  const reached = STAGES.filter(s => since >= s.day)
  const latest = reached[reached.length - 1]
  if (!latest || (Array.isArray(seen) && seen.includes(latest.day))) return null
  return { ...latest, since }
}

/** What S.ptdStagesSeen holds once `day` is seen: that stage and every one before it, sorted. */
export function stagesSeenAfter(seen, day) {
  const had = (Array.isArray(seen) ? seen : []).filter(d => STAGES.some(s => s.day === d))
  return [...new Set([...had, ...STAGES.filter(s => s.day <= day).map(s => s.day)])].sort((a, b) => a - b)
}
