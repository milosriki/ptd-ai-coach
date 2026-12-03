// The one-tap adapter on the Train hub: today's planned session, reshaped before it starts for
// the time there is, the kit that is at hand and the muscles that are sore. Pure, so the hub only
// draws what this decides (lib/coach-adapt.js is the other half: the Coach's changes to a session
// already running).
//
//   adaptPlannedSession(S, { tierMinutes, equipment, excludedMuscles }, today)
//     -> { next, diff, snapshot, minutes, opts }
//   applyAdapt(s, result)      writes `next` into the routines and remembers how to undo it
//   undoAdapt(s, snapshot)     puts every routine back exactly as it was
//   expireAdapt(s, today)      yesterday's adaptation was for yesterday: it is taken back
//
// What it will and will not do:
//   - It never reorders. Stretches at the start stay a warm-up, stretches at the end a cool-down,
//     and the lifts between them keep their order, so warm-up -> main -> cool-down holds.
//   - A slot is swapped only when the kit rules its exercise out, and then for one that trains
//     the same muscle first. A slot whose own muscle is sore is left out, not swapped: there is no
//     exercise that both keeps the muscle and spares it.
//   - A superset stays paired: it is shortened or dropped as a whole, never one member of it.
//   - Reps, loads and the progression rule are not touched. A swapped-in exercise starts with no
//     load of its own; the app fills in what was last lifted, as for any exercise added by hand.
import { CATALOGUE, EXIDX, everydayScore, isHold } from './exercises.js'
import { MUSCLES, canonicalMuscle, expandSlug, muscleWeightsOf } from './muscles.js'
import { cleanupSg, effectiveRoutines, modeOf, supersetUnits } from './history.js'
import { estimateMinutes } from './session-builder.js'
import { todayISO } from './format.js'

/** The four named session lengths. `sets` caps a lift's working sets in the short ones. */
export const TIERS = [
  { minutes: 20, name: 'Burst 20', sets: 2 },
  { minutes: 30, name: 'Boost 30', sets: 3 },
  { minutes: 45, name: 'Power 45', sets: Infinity },
  { minutes: 60, name: 'Endurance 60', sets: Infinity },
]
export const EQUIPMENT = ['gym', 'dumbbells', 'bodyweight']
export const DEFAULT_TIER = 45
export const DEFAULT_EQUIPMENT = 'gym'
// Minutes a session may run past its tier before something more is taken out.
export const TIER_SLACK = 2
// A session never shrinks below this many lifts (a superset counts as one).
export const MIN_UNITS = 2
export const MAX_SETS = 6

// What each kit choice has at hand, in the catalogue's own words. A full gym has everything.
const KIT = {
  dumbbells: new Set(['dumbbell', 'body weight']),
  bodyweight: new Set(['body weight']),
}
const STRETCHY = new Set(['stretching', 'mobility', 'rehab', 'yoga', 'pilates'])
// The catalogue has no difficulty level, so the name has to say it: gymnastics moves are not what
// a stand-in should be, and with no kit at all neither is a move that needs bars, rings or straps.
const ADVANCED = /handstand|planche|muscle[- ]up|pistol|one arm|one leg|single leg squat|clap|archer|human flag|front lever|back lever|dragon|l-sit|iron cross|typewriter|superman push/i
const NEEDS_FIXTURE = /pull[- ]?up|chin[- ]?up|suspen|ring\b|rings\b|hanging|parallel bar|\bbar\b|towel|rope|chest dip|triceps dip|\bdips?\b(?!.*bench)/i
const LIFTS = new Set(['strength', 'calisthenics'])

/** The tier nearest to a number of minutes (a tie goes to the shorter one). */
export function tierOf(minutes) {
  const m = Number(minutes)
  if (!Number.isFinite(m)) return TIERS.find(x => x.minutes === DEFAULT_TIER)
  return TIERS.reduce((best, x) => (Math.abs(x.minutes - m) < Math.abs(best.minutes - m) ? x : best), TIERS[0])
}
export const cleanEquipment = v => (EQUIPMENT.includes(v) ? v : DEFAULT_EQUIPMENT)

/** Sore muscles as the map's own slugs: a generic shoulder is its three heads, junk is dropped. */
export function cleanMuscles(list) {
  const out = []
  for (const v of Array.isArray(list) ? list : []) {
    for (const slug of expandSlug(canonicalMuscle(v))) if (MUSCLES.includes(slug) && !out.includes(slug)) out.push(slug)
  }
  return out
}

const clone = v => JSON.parse(JSON.stringify(v))
const exOf = slot => EXIDX[slot?.id] || null
const stretchy = ex => !!ex && STRETCHY.has(ex.cat)
const cardio = ex => !!ex && (ex.bp === 'cardio' || ex.cat === 'cardio')

/**
 * The muscles an exercise trains first: the ones at (or right at) its heaviest weight in the
 * muscle model. An exercise the app knows nothing about has none, and is never judged by them.
 */
export function primaryMuscles(ex) {
  if (!ex) return []
  const w = muscleWeightsOf(ex)
  const top = Math.max(0, ...Object.values(w))
  if (!top) return []
  return MUSCLES.filter(m => (w[m] || 0) >= top * 0.9)
}

const allowedBy = (equipment, ex) => equipment === 'gym' || !KIT[equipment] || !ex?.eq || KIT[equipment].has(ex.eq)
const hitsAny = (ex, sore) => sore.length > 0 && primaryMuscles(ex).some(m => sore.includes(m))

/**
 * The exercise that stands in for `ex` with the kit at hand: one that trains the same muscle
 * first, is not sore itself, is not in the session already, and is the most everyday of those.
 * Ties go to the lower id, so the same question always has the same answer. Null when none fits.
 */
export function replacementFor(ex, equipment, { sore = [], taken = new Set(), pool = CATALOGUE } = {}) {
  if (!ex) return null
  const want = primaryMuscles(ex)
  if (!want.length) return null
  const hold = isHold(ex)
  let best = null, bestScore = -Infinity
  for (const c of pool) {
    if (c.id === ex.id || taken.has(c.id) || !allowedBy(equipment, c)) continue
    // A lift stands in for a lift, a stretch for a stretch, cardio for cardio, a hold for a hold.
    if (stretchy(ex) ? c.cat !== ex.cat : cardio(ex) ? !cardio(c) : !(LIFTS.has(c.cat) || c.cat === ex.cat) || cardio(c)) continue
    if (isHold(c) !== hold) continue
    const prim = primaryMuscles(c)
    if (!prim.includes(want[0])) continue
    if (sore.length && prim.some(m => sore.includes(m))) continue
    const score = (c.tg === ex.tg ? 4 : 0) + (c.bp === ex.bp ? 2 : 0) + (prim[0] === want[0] ? 1 : 0)
      + (equipment === 'dumbbells' && c.eq === 'dumbbell' ? 1 : 0) + everydayScore(c)
      - (ADVANCED.test(c.n) ? 10 : 0) - (c.eq === 'body weight' && NEEDS_FIXTURE.test(c.n) && !/bench dip/i.test(c.n) ? 6 : 0)
    if (score > bestScore || (score === bestScore && String(c.id) < String(best.id))) { best = c; bestScore = score }
  }
  return best
}

// The routine entry a swapped-in exercise starts with: the slot's sets, reps, rest and superset,
// and no load, tempo or note of the exercise it replaces.
function swapSlot(slot, to) {
  const out = { id: to.id, sets: Math.max(1, slot.sets || 1), weight: 0 }
  if (modeOf(slot) === 'time' && isHold(to)) { out.mode = 'time'; out.sec = slot.sec || 30 }
  else out.reps = slot.reps || 10
  for (const k of ['restSec', 'sg', 'sgName', 'sgRest']) if (slot[k] != null) out[k] = slot[k]
  return out
}

const minutesOf = (slots, restSec) => estimateMinutes(slots.map(s => ({ ...s, mode: modeOf(s), restSec: s.restSec || restSec })))

/**
 * Today's planned session, adapted. `S` is read, never changed. With an adaptation already made
 * today, the answer starts again from the plan as it was before it, so a second tap on a chip is
 * a new choice and not a change on top of a change.
 */
export function adaptPlannedSession(S, { tierMinutes = DEFAULT_TIER, equipment = DEFAULT_EQUIPMENT, excludedMuscles = [] } = {}, today = todayISO()) {
  const tier = tierOf(tierMinutes)
  const kit = cleanEquipment(equipment)
  const sore = cleanMuscles(excludedMuscles)
  const opts = { tierMinutes: tier.minutes, equipment: kit, excludedMuscles: sore }
  const held = S?.ptdAdapt?.day === today ? S.ptdAdapt.snapshot : null
  const routines = effectiveRoutines(S, today)
  const base = routines.map(r => {
    const was = held?.routines?.find(x => x.id === r.id)
    return { id: r.id, ex: clone(was ? was.ex : r.ex || []) }
  })
  const snapshot = { day: today, routines: clone(base) }
  const restSec = Number(S?.restSec) > 0 ? Number(S.restSec) : 90
  const diff = { swapped: [], removed: [], sets: [], minutes: { before: minutesOf(base.flatMap(r => r.ex), restSec), after: 0 }, changed: false }

  // 1. Kit and sore muscles, slot by slot, in place.
  const taken = new Set(base.flatMap(r => r.ex.map(s => s.id)))
  let work = base.map(r => ({ id: r.id, ex: [] }))
  base.forEach((r, ri) => {
    for (const slot of r.ex) {
      const ex = exOf(slot)
      if (ex && hitsAny(ex, sore)) { diff.removed.push({ rid: r.id, id: slot.id, reason: 'sore' }); continue }
      if (ex && !allowedBy(kit, ex)) {
        const to = replacementFor(ex, kit, { sore, taken })
        if (!to) { diff.removed.push({ rid: r.id, id: slot.id, reason: 'equipment' }); continue }
        taken.add(to.id)
        diff.swapped.push({ rid: r.id, from: slot.id, to: to.id })
        work[ri].ex.push(swapSlot(slot, to))
        continue
      }
      work[ri].ex.push(slot)
    }
  })

  // 2. The time there is. A lift is anything that is not a stretch; cardio counts as one.
  const isLift = slot => !stretchy(exOf(slot))
  const setsBefore = new Map()
  const noteSets = (rid, slot, to) => {
    const key = rid + '|' + slot.id
    if (!setsBefore.has(key)) setsBefore.set(key, { rid, id: slot.id, from: slot.sets || 1 })
    slot.sets = to
  }
  for (const r of work) for (const slot of r.ex) {
    if (isLift(slot) && (slot.sets || 1) > tier.sets) noteSets(r.id, slot, tier.sets)
  }
  const total = () => minutesOf(work.flatMap(r => r.ex), restSec)
  // The lifts as units (a superset is one), last first: accessories sit at the end of a routine.
  const liftUnits = () => {
    const out = []
    work.forEach((r, ri) => supersetUnits(r.ex).forEach(unit => { if (unit.some(i => isLift(r.ex[i]))) out.push({ ri, unit }) }))
    return out
  }
  while (total() > tier.minutes + TIER_SLACK) {
    const units = liftUnits()
    if (units.length <= MIN_UNITS) break
    const { ri, unit } = units[units.length - 1]
    for (const i of unit) diff.removed.push({ rid: work[ri].id, id: work[ri].ex[i].id, reason: 'time' })
    work[ri].ex = work[ri].ex.filter((_, i) => !unit.includes(i))
  }
  // Still over with the fewest lifts allowed: a set off each, the longest first, down to one.
  while (total() > tier.minutes + TIER_SLACK) {
    const slots = work.flatMap(r => r.ex.map(slot => ({ rid: r.id, slot }))).filter(x => isLift(x.slot) && (x.slot.sets || 1) > 1)
    if (!slots.length) break
    const most = Math.max(...slots.map(x => x.slot.sets))
    const pick = slots.filter(x => x.slot.sets === most).pop()
    noteSets(pick.rid, pick.slot, pick.slot.sets - 1)
  }
  // The long tier with room to spare: a set more on each lift from the top, while it still fits.
  if (tier.minutes >= 60) {
    for (let pass = 0; pass < 2; pass++) {
      for (const r of work) for (const slot of r.ex) {
        if (!isLift(slot) || cardio(exOf(slot)) || (slot.sets || 1) >= MAX_SETS) continue
        const was = slot.sets || 1
        noteSets(r.id, slot, was + 1)
        if (total() > tier.minutes) { slot.sets = was; if (setsBefore.get(r.id + '|' + slot.id)?.from === was) setsBefore.delete(r.id + '|' + slot.id) }
      }
    }
  }
  // A superset left with one member is a plain exercise again.
  for (const r of work) cleanupSg(r.ex)

  for (const [, v] of setsBefore) {
    const slot = work.find(r => r.id === v.rid)?.ex.find(s => s.id === v.id)
    if (slot && slot.sets !== v.from) diff.sets.push({ rid: v.rid, id: v.id, from: v.from, to: slot.sets })
  }
  diff.minutes.after = total()
  diff.changed = diff.swapped.length + diff.removed.length + diff.sets.length > 0
  return { next: work, diff, snapshot, minutes: diff.minutes.after, opts }
}

/** Writes an adaptation into the plan (a draft of S) and remembers how to take it back. */
export function applyAdapt(s, result) {
  if (!s || !result?.snapshot) return false
  for (const r of result.next) {
    const routine = s.routines?.find(x => x.id === r.id)
    if (routine) routine.ex = clone(r.ex)
  }
  // A sore muscle is remembered even when nothing in today's plan trains it first: it was said.
  if (result.diff.changed) rememberAdaptDay(s, result.snapshot.day)
  if (result.diff.changed || result.opts.excludedMuscles.length) s.ptdAdapt = { day: result.snapshot.day, opts: clone(result.opts), snapshot: clone(result.snapshot),next: clone(result.next) }
  else delete s.ptdAdapt
  return true
}

// The days a plan was adapted on (`S.ptdAdaptDays`, newest 60 kept). A day counts as an adapted
// workout once a workout is logged on it: that is what the "first adapted workout" badge reads.
const ADAPT_DAYS_KEPT = 60
const hasWorkoutOn = (s, day) => (s?.workouts || []).some(w => w?.d === day)
function rememberAdaptDay(s, day) {
  if (!day) return
  const days = Array.isArray(s.ptdAdaptDays) ? s.ptdAdaptDays.filter(d => d !== day) : []
  s.ptdAdaptDays = [...days, day].slice(-ADAPT_DAYS_KEPT)
}
export const adaptedWorkoutCount = S => (Array.isArray(S?.ptdAdaptDays) ? S.ptdAdaptDays : []).filter(d => hasWorkoutOn(S, d)).length

/** Puts every routine of a snapshot back exactly as it was. Returns how many it restored. */
export function undoAdapt(s, snapshot = s?.ptdAdapt?.snapshot) {
  let n = 0
  for (const was of snapshot?.routines || []) {
    const routine = s?.routines?.find(x => x.id === was.id)
    if (!routine) continue
    routine.ex = clone(was.ex)
    n++
  }
  // An undone day was never trained adapted, unless its workout is already in the log.
  const day = s?.ptdAdapt?.day || snapshot?.day
  if (s && day && Array.isArray(s.ptdAdaptDays) && !hasWorkoutOn(s, day)) s.ptdAdaptDays = s.ptdAdaptDays.filter(d => d !== day)
  if (s && s.ptdAdapt) delete s.ptdAdapt
  return n
}

/**
 * An adaptation is for its day. On a later day it is taken back, routine by routine, but only
 * where the routine is still what the adaptation left: one edited since is the member's own now.
 * Returns true when there was one to settle.
 */
export function expireAdapt(s, today = todayISO()) {
  const a = s?.ptdAdapt
  if (!a || !a.day || a.day >= today) return false
  for (const was of a.snapshot?.routines || []) {
    const routine = s.routines?.find(x => x.id === was.id)
    const left = a.next?.find(x => x.id === was.id)
    if (routine && left && JSON.stringify(routine.ex) === JSON.stringify(left.ex)) routine.ex = clone(was.ex)
  }
  delete s.ptdAdapt
  return true
}

/** About how long today's plan takes as it stands now, in minutes (0 on a rest day). */
export function plannedMinutes(S, today = todayISO()) {
  if (!S || !S.dayPlan || !Array.isArray(S.routines)) return 0
  const restSec = Number(S?.restSec) > 0 ? Number(S.restSec) : 90
  return minutesOf(effectiveRoutines(S, today).flatMap(r => r.ex || []), restSec)
}

/** True when today's plan is one the adapter changed (the hub's "Hotel ready" and Undo). */
export const adaptedToday = (S, today = todayISO()) => S?.ptdAdapt?.day === today

// --- readiness, as the hub shows it ---------------------------------------------------------
// Six parts of the body, each the map's muscles it stands for. A part reads as ready as its most
// tired muscle: fatigue runs 0 (fresh) to 1 (lib/recovery.js fatigueOf), readiness is its mirror
// in percent. Tapping a part marks its muscles sore, which leaves their lifts out of today.
export const REGIONS = [
  { id: 'chest', name: 'Chest', muscles: ['chest'] },
  { id: 'back', name: 'Back', muscles: ['lats', 'upper-back', 'trapezius', 'lower-back'] },
  { id: 'legs', name: 'Legs', muscles: ['quadriceps', 'hamstring', 'gluteal', 'adductors', 'calves'] },
  { id: 'shoulders', name: 'Shoulders', muscles: ['front-delts', 'side-delts', 'rear-delts'] },
  { id: 'arms', name: 'Arms', muscles: ['biceps', 'triceps', 'forearm'] },
  { id: 'core', name: 'Core', muscles: ['abs', 'obliques'] },
]

/** The part of the body a muscle belongs to, or null for one the six parts leave out. */
export const regionOf = slug => REGIONS.find(r => r.muscles.includes(slug)) || null

/** How ready a part is, 0 to 100: the mirror of its most tired muscle's fatigue. */
export function readinessOf(fatigue, regionId) {
  const region = REGIONS.find(r => r.id === regionId)
  if (!region) return 100
  const worst = Math.max(0, ...region.muscles.map(m => Number(fatigue?.[m]) || 0))
  return Math.round((1 - Math.min(1, worst)) * 100)
}
