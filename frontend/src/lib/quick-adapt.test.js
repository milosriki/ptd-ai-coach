import { describe, expect, it } from 'vitest'
import { EXIDX } from './exercises.js'
import {
  DEFAULT_EQUIPMENT, DEFAULT_TIER, MIN_UNITS, REGIONS, TIERS, TIER_SLACK, readinessOf, regionOf,
  adaptPlannedSession, adaptedToday, adaptedWorkoutCount, applyAdapt, cleanEquipment, cleanMuscles, expireAdapt,
  plannedMinutes, primaryMuscles, replacementFor, tierOf, undoAdapt,
} from './quick-adapt.js'

// A Monday. Push day on Mondays: bench, overhead press, cable raise, cable pushdown, leg extension.
const TODAY = '2026-11-30'
const BENCH = '0025', OHP = '0091', RAISE = '0178', PUSHDOWN = '0201', LEGEXT = '0585', ROW = '0861', SQUAT = '0043', CURL = '0294'
const STRETCH = '3244', PLANK = '4170'
const slot = (id, sets = 4, reps = 8, more = {}) => ({ id, sets, reps, weight: 0, ...more })
const state = (ex, more = {}) => ({
  routines: [{ id: 'r1', name: 'Push', emoji: 'figureStrength', ex }],
  week: { 1: ['r1'] }, dayPlan: {}, workouts: [], restSec: 90, ...more,
})
const push = () => state([slot(BENCH), slot(OHP), slot(RAISE, 3, 12), slot(PUSHDOWN, 3, 12), slot(LEGEXT, 3, 12)])
const eqOf = id => EXIDX[id].eq
const ids = r => r.next[0].ex.map(s => s.id)

describe('tiers and inputs', () => {
  it('names the four session lengths', () => {
    expect(TIERS.map(t => t.name)).toEqual(['Burst 20', 'Boost 30', 'Power 45', 'Endurance 60'])
    expect(TIERS.map(t => t.minutes)).toEqual([20, 30, 45, 60])
  })

  it('snaps any number of minutes to the nearest tier', () => {
    expect(tierOf(20).name).toBe('Burst 20')
    expect(tierOf(15).name).toBe('Burst 20')
    expect(tierOf(33).name).toBe('Boost 30')
    expect(tierOf(50).name).toBe('Power 45')
    expect(tierOf(90).name).toBe('Endurance 60')
    expect(tierOf('nonsense').minutes).toBe(DEFAULT_TIER)
  })

  it('cleans the kit and the sore muscles it is handed', () => {
    expect(cleanEquipment('dumbbells')).toBe('dumbbells')
    expect(cleanEquipment('rocket')).toBe(DEFAULT_EQUIPMENT)
    expect(cleanMuscles(['chest', 'chest', 'nonsense', null])).toEqual(['chest'])
    expect(cleanMuscles(['deltoids'])).toEqual(['front-delts', 'side-delts', 'rear-delts'])
    expect(cleanMuscles(undefined)).toEqual([])
  })

  it('knows what an exercise trains first', () => {
    expect(primaryMuscles(EXIDX[BENCH])).toContain('chest')
    expect(primaryMuscles(EXIDX[CURL])).toContain('biceps')
    expect(primaryMuscles(null)).toEqual([])
  })
})

describe('adaptPlannedSession', () => {
  it('leaves a plan alone that already fits: nothing swapped, nothing removed', () => {
    const S = state([slot(BENCH, 3), slot(ROW, 3)])
    const r = adaptPlannedSession(S, { tierMinutes: 45, equipment: 'gym' }, TODAY)
    expect(r.diff.changed).toBe(false)
    expect(r.next[0].ex).toEqual(S.routines[0].ex)
    expect(r.diff.minutes.after).toBe(r.diff.minutes.before)
  })

  it('never changes the state it reads', () => {
    const S = push()
    const before = JSON.stringify(S)
    adaptPlannedSession(S, { tierMinutes: 20, equipment: 'bodyweight', excludedMuscles: ['chest'] }, TODAY)
    expect(JSON.stringify(S)).toBe(before)
  })

  it('dumbbells: every exercise left is a dumbbell or bodyweight one, each swap keeps the muscle', () => {
    const r = adaptPlannedSession(push(), { tierMinutes: 60, equipment: 'dumbbells' }, TODAY)
    for (const id of ids(r)) expect(['dumbbell', 'body weight'], id).toContain(eqOf(id))
    expect(r.diff.swapped.length).toBeGreaterThanOrEqual(4)
    for (const s of r.diff.swapped) {
      expect(primaryMuscles(EXIDX[s.to]), s.from + ' -> ' + s.to).toContain(primaryMuscles(EXIDX[s.from])[0])
      expect(s.rid).toBe('r1')
    }
    expect(new Set(ids(r)).size).toBe(ids(r).length)
  })

  it('bodyweight: nothing left needs kit (the hotel-room case)', () => {
    const r = adaptPlannedSession(push(), { tierMinutes: 20, equipment: 'bodyweight' }, TODAY)
    expect(ids(r).length).toBeGreaterThanOrEqual(MIN_UNITS)
    for (const id of ids(r)) expect(eqOf(id), id).toBe('body weight')
  })

  it('a swapped-in slot keeps the sets, reps and rest of its slot and starts with no load', () => {
    const S = state([slot(BENCH, 4, 6, { restSec: 150, weight: 80, tempo: '3-1-1' })])
    const r = adaptPlannedSession(S, { tierMinutes: 45, equipment: 'dumbbells' }, TODAY)
    expect(r.next[0].ex[0]).toMatchObject({ sets: 4, reps: 6, restSec: 150, weight: 0 })
    expect(r.next[0].ex[0].id).not.toBe(BENCH)
    expect(r.next[0].ex[0].tempo).toBeUndefined()
  })

  it('sore muscles: every lift that trains one first is left out, and none is swapped in', () => {
    const r = adaptPlannedSession(push(), { tierMinutes: 60, equipment: 'bodyweight', excludedMuscles: ['deltoids'] }, TODAY)
    const sore = ['front-delts', 'side-delts', 'rear-delts']
    for (const id of ids(r)) expect(primaryMuscles(EXIDX[id]).some(m => sore.includes(m)), id).toBe(false)
    expect(r.diff.removed.filter(x => x.reason === 'sore').map(x => x.id)).toEqual(expect.arrayContaining([OHP, RAISE]))
    expect(r.opts.excludedMuscles).toEqual(sore)
  })

  it('Burst 20: at most two working sets a lift, and the session fits the tier', () => {
    const r = adaptPlannedSession(push(), { tierMinutes: 20, equipment: 'gym' }, TODAY)
    for (const s of r.next[0].ex) expect(s.sets).toBeLessThanOrEqual(2)
    expect(r.minutes).toBeLessThanOrEqual(20 + TIER_SLACK)
    expect(r.diff.minutes.before).toBeGreaterThan(r.diff.minutes.after)
    expect(r.diff.sets.some(x => x.id === BENCH && x.from === 4 && x.to <= 2)).toBe(true)
    // what goes for time goes from the end: the first lift of the day stays
    expect(ids(r)[0]).toBe(BENCH)
    for (const x of r.diff.removed) expect(x.reason).toBe('time')
  })

  it('Boost 30 caps a lift at three sets', () => {
    const r = adaptPlannedSession(push(), { tierMinutes: 30, equipment: 'gym' }, TODAY)
    for (const s of r.next[0].ex) expect(s.sets).toBeLessThanOrEqual(3)
    expect(r.minutes).toBeLessThanOrEqual(30 + TIER_SLACK)
  })

  it('never shrinks below two lifts, however little time there is', () => {
    const long = state([slot(BENCH, 6, 20, { restSec: 300 }), slot(ROW, 6, 20, { restSec: 300 }), slot(SQUAT, 6, 20, { restSec: 300 })])
    const r = adaptPlannedSession(long, { tierMinutes: 20 }, TODAY)
    expect(ids(r)).toEqual([BENCH, ROW])
    for (const s of r.next[0].ex) expect(s.sets).toBeGreaterThanOrEqual(1)
  })

  it('Endurance 60 adds volume to a short plan, a set at a time, and stays within the hour', () => {
    const S = state([slot(BENCH, 3), slot(ROW, 3), slot(SQUAT, 3)])
    const r = adaptPlannedSession(S, { tierMinutes: 60 }, TODAY)
    expect(r.minutes).toBeLessThanOrEqual(60)
    expect(r.next[0].ex.reduce((n, s) => n + s.sets, 0)).toBeGreaterThan(9)
    expect(ids(r)).toEqual([BENCH, ROW, SQUAT])
    for (const x of r.diff.sets) expect(x.to).toBeGreaterThan(x.from)
  })

  it('keeps the order: warm-up stretch first, cool-down stretch last, lifts between', () => {
    const S = state([slot(STRETCH, 1, 10), slot(BENCH), slot(OHP), slot(PUSHDOWN, 3, 12), slot(LEGEXT, 3, 12), slot(STRETCH, 1, 10)])
    const r = adaptPlannedSession(S, { tierMinutes: 20, equipment: 'dumbbells' }, TODAY)
    const out = ids(r)
    expect(out[0]).toBe(STRETCH)
    expect(out.at(-1)).toBe(STRETCH)
    expect(out.length).toBeGreaterThanOrEqual(4)
  })

  it('a superset stays paired: dropped whole for time, never one member of it', () => {
    const S = state([slot(BENCH, 5, 10, { restSec: 180 }), slot(ROW, 5, 10, { restSec: 180 }),
      slot(RAISE, 4, 12, { sg: 'g1', sgName: 'Arms' }), slot(PUSHDOWN, 4, 12, { sg: 'g1', sgName: 'Arms' })])
    const r = adaptPlannedSession(S, { tierMinutes: 20 }, TODAY)
    const left = r.next[0].ex.filter(s => s.sg === 'g1').length
    expect([0, 2]).toContain(left)
    const kept = adaptPlannedSession(S, { tierMinutes: 60 }, TODAY)
    expect(kept.next[0].ex.filter(s => s.sg === 'g1').length).toBe(2)
  })

  it('a superset whose partner is sore becomes a plain exercise', () => {
    const S = state([slot(BENCH, 3, 10, { sg: 'g1', sgRest: 60 }), slot(ROW, 3, 10, { sg: 'g1', sgRest: 60 })])
    const r = adaptPlannedSession(S, { tierMinutes: 45, excludedMuscles: ['chest'] }, TODAY)
    expect(ids(r)).toEqual([ROW])
    expect(r.next[0].ex[0].sg).toBeUndefined()
    expect(r.next[0].ex[0].sgRest).toBeUndefined()
  })

  it('a bodyweight hold needs no swap and keeps its seconds', () => {
    const S = state([{ id: PLANK, sets: 3, mode: 'time', sec: 40, weight: 0 }, slot(BENCH)])
    const r = adaptPlannedSession(S, { tierMinutes: 45, equipment: 'bodyweight' }, TODAY)
    expect(r.next[0].ex[0]).toEqual(S.routines[0].ex[0])   // a bodyweight plank needs no swap
  })

  it('an exercise the catalogue does not know is left as it is', () => {
    const S = state([slot('my-own-thing', 3, 10), slot(BENCH)])
    const r = adaptPlannedSession(S, { tierMinutes: 45, equipment: 'bodyweight', excludedMuscles: ['chest'] }, TODAY)
    expect(ids(r)).toEqual(['my-own-thing'])
  })

  it('plannedMinutes reads the plan as it stands, and 0 on a rest day', () => {
    const S = push()
    const r = adaptPlannedSession(S, { tierMinutes: 20 }, TODAY)
    expect(plannedMinutes(S, TODAY)).toBe(r.diff.minutes.before)
    applyAdapt(S, r)
    expect(plannedMinutes(S, TODAY)).toBe(r.minutes)
    expect(plannedMinutes(state([slot(BENCH)], { week: {} }), TODAY)).toBe(0)
  })

  it('a rest day has nothing to adapt', () => {
    const S = state([slot(BENCH)], { week: {} })
    const r = adaptPlannedSession(S, { tierMinutes: 20 }, TODAY)
    expect(r.next).toEqual([])
    expect(r.diff.changed).toBe(false)
    expect(r.minutes).toBe(0)
  })

  it('a day with two routines shares one clock between them', () => {
    const S = state([], {
      routines: [{ id: 'r1', name: 'Push', ex: [slot(BENCH), slot(OHP)] }, { id: 'r2', name: 'Pull', ex: [slot(ROW), slot(CURL, 3, 12)] }],
      week: { 1: ['r1', 'r2'] },
    })
    const r = adaptPlannedSession(S, { tierMinutes: 20 }, TODAY)
    expect(r.next.map(x => x.id)).toEqual(['r1', 'r2'])
    expect(r.minutes).toBeLessThanOrEqual(20 + TIER_SLACK)
    expect(r.next[0].ex[0].id).toBe(BENCH)
  })

  it('is the same every time it is asked the same thing', () => {
    const a = adaptPlannedSession(push(), { tierMinutes: 30, equipment: 'dumbbells', excludedMuscles: ['triceps'] }, TODAY)
    const b = adaptPlannedSession(push(), { tierMinutes: 30, equipment: 'dumbbells', excludedMuscles: ['triceps'] }, TODAY)
    expect(a).toEqual(b)
  })
})

describe('replacementFor', () => {
  it('with no kit it does not reach for gymnastics or for bars, rings and straps when a plain move exists', () => {
    for (const id of [BENCH, OHP, RAISE, PUSHDOWN, LEGEXT, ROW, SQUAT]) {
      const to = replacementFor(EXIDX[id], 'bodyweight')
      expect(to, id).not.toBeNull()
      expect(to.n, id + ' -> ' + to.n).not.toMatch(/handstand|planche|muscle[- ]up|pistol|suspen|ring|pull[- ]?up|chin[- ]?up/i)
    }
  })

  it('finds a same-muscle exercise for the kit, the same one each time', () => {
    const a = replacementFor(EXIDX[BENCH], 'dumbbells')
    expect(a.eq).toMatch(/dumbbell|body weight/)
    expect(primaryMuscles(a)).toContain('chest')
    expect(replacementFor(EXIDX[BENCH], 'dumbbells').id).toBe(a.id)
  })

  it('skips what is taken already and what is sore, and says so when nothing is left', () => {
    const a = replacementFor(EXIDX[BENCH], 'bodyweight')
    const b = replacementFor(EXIDX[BENCH], 'bodyweight', { taken: new Set([a.id]) })
    expect(b.id).not.toBe(a.id)
    expect(replacementFor(EXIDX[BENCH], 'bodyweight', { sore: ['chest'] })).toBeNull()
    expect(replacementFor(null, 'bodyweight')).toBeNull()
  })
})

describe('applyAdapt, undoAdapt and expireAdapt', () => {
  it('apply writes the plan, undo restores it exactly', () => {
    const S = push()
    const before = JSON.stringify(S.routines)
    const r = adaptPlannedSession(S, { tierMinutes: 20, equipment: 'dumbbells', excludedMuscles: ['triceps'] }, TODAY)
    applyAdapt(S, r)
    expect(JSON.stringify(S.routines)).not.toBe(before)
    expect(adaptedToday(S, TODAY)).toBe(true)
    expect(S.ptdAdapt.opts).toEqual({ tierMinutes: 20, equipment: 'dumbbells', excludedMuscles: ['triceps'] })
    expect(undoAdapt(S, r.snapshot)).toBe(1)
    expect(JSON.stringify(S.routines)).toBe(before)
    expect(S.ptdAdapt).toBeUndefined()
    expect(adaptedToday(S, TODAY)).toBe(false)
  })

  it('a second choice starts from the plan as it was, not from the first choice', () => {
    const S = push()
    const before = JSON.stringify(S.routines)
    applyAdapt(S, adaptPlannedSession(S, { tierMinutes: 20, equipment: 'bodyweight' }, TODAY))
    const again = adaptPlannedSession(S, { tierMinutes: 60, equipment: 'gym' }, TODAY)
    expect(JSON.stringify(again.snapshot.routines.map(r => ({ ...S.routines[0], ex: r.ex })))).toBe(before)
    applyAdapt(S, again)
    // Full gym and the long tier on the original plan: the original exercises are all back.
    expect(S.routines[0].ex.map(s => s.id)).toEqual([BENCH, OHP, RAISE, PUSHDOWN, LEGEXT])
    undoAdapt(S)
    expect(JSON.stringify(S.routines)).toBe(before)
  })

  it('a choice that changes nothing leaves no adaptation behind', () => {
    const S = state([slot(BENCH, 3), slot(ROW, 3)])
    applyAdapt(S, adaptPlannedSession(S, { tierMinutes: 45 }, TODAY))
    expect(S.ptdAdapt).toBeUndefined()
  })

  it('but a sore muscle is remembered for the day even when no lift of the plan trains it first', () => {
    const S = state([slot(BENCH, 3), slot(ROW, 3)])
    const before = JSON.stringify(S.routines)
    applyAdapt(S, adaptPlannedSession(S, { tierMinutes: 45, excludedMuscles: ['calves'] }, TODAY))
    expect(S.ptdAdapt.opts.excludedMuscles).toEqual(['calves'])
    expect(JSON.stringify(S.routines)).toBe(before)
    undoAdapt(S)
    expect(S.ptdAdapt).toBeUndefined()
  })

  it('the next day takes yesterday\'s adaptation back', () => {
    const S = push()
    const before = JSON.stringify(S.routines)
    applyAdapt(S, adaptPlannedSession(S, { tierMinutes: 20, equipment: 'bodyweight' }, TODAY))
    expect(expireAdapt(S, TODAY)).toBe(false)             // still today
    expect(expireAdapt(S, '2026-12-01')).toBe(true)
    expect(JSON.stringify(S.routines)).toBe(before)
    expect(S.ptdAdapt).toBeUndefined()
    expect(expireAdapt(S, '2026-12-02')).toBe(false)
  })

  it('but not a routine the member edited since: that one is theirs now', () => {
    const S = push()
    applyAdapt(S, adaptPlannedSession(S, { tierMinutes: 20, equipment: 'bodyweight' }, TODAY))
    S.routines[0].ex.push(slot(CURL, 2, 15))
    const edited = JSON.stringify(S.routines)
    expect(expireAdapt(S, '2026-12-01')).toBe(true)
    expect(JSON.stringify(S.routines)).toBe(edited)
    expect(S.ptdAdapt).toBeUndefined()
  })

  it('an adapted day counts as an adapted workout once a workout is logged that day', () => {
    const S = push()
    expect(adaptedWorkoutCount(S)).toBe(0)
    applyAdapt(S, adaptPlannedSession(S, { tierMinutes: 20, equipment: 'bodyweight', excludedMuscles: [] }, TODAY))
    expect(S.ptdAdaptDays).toEqual([TODAY])
    expect(adaptedWorkoutCount(S)).toBe(0)
    S.workouts.push({ id: 'w1', d: TODAY, entries: [] })
    expect(adaptedWorkoutCount(S)).toBe(1)
    // a second choice the same day is still one day, and the next day's tidy-up keeps the count
    applyAdapt(S, adaptPlannedSession(S, { tierMinutes: 30, equipment: 'bodyweight', excludedMuscles: [] }, TODAY))
    expect(S.ptdAdaptDays).toEqual([TODAY])
    expireAdapt(S, '2026-12-01')
    expect(adaptedWorkoutCount(S)).toBe(1)
  })

  it('undo forgets the adapted day, unless its workout is already done', () => {
    const S = push()
    applyAdapt(S, adaptPlannedSession(S, { tierMinutes: 20, equipment: DEFAULT_EQUIPMENT, excludedMuscles: [] }, TODAY))
    undoAdapt(S)
    expect(S.ptdAdaptDays || []).toEqual([])
    applyAdapt(S, adaptPlannedSession(S, { tierMinutes: 20, equipment: DEFAULT_EQUIPMENT, excludedMuscles: [] }, TODAY))
    S.workouts.push({ id: 'w1', d: TODAY, entries: [] })
    undoAdapt(S)
    expect(adaptedWorkoutCount(S)).toBe(1)
  })

  it('undo of a routine that is gone restores the rest and does not throw', () => {
    const S = push()
    const r = adaptPlannedSession(S, { tierMinutes: 20 }, TODAY)
    applyAdapt(S, r)
    S.routines = []
    expect(undoAdapt(S, r.snapshot)).toBe(0)
  })
})

describe('readiness by part of the body', () => {
  it('names six parts, each made of muscles the map draws, none twice', () => {
    expect(REGIONS.map(r => r.id)).toEqual(['chest', 'back', 'legs', 'shoulders', 'arms', 'core'])
    const all = REGIONS.flatMap(r => r.muscles)
    expect(new Set(all).size).toBe(all.length)
    expect(cleanMuscles(all)).toEqual(expect.arrayContaining(all))
  })

  it('reads a part as ready as its most tired muscle', () => {
    expect(readinessOf({}, 'chest')).toBe(100)
    expect(readinessOf({ chest: 0.06 }, 'chest')).toBe(94)
    expect(readinessOf({ biceps: 0.1, triceps: 0.28 }, 'arms')).toBe(72)
    expect(readinessOf({ chest: 3 }, 'chest')).toBe(0)
    expect(readinessOf({ chest: 0.5 }, 'nowhere')).toBe(100)
  })

  it('finds the part a muscle belongs to', () => {
    expect(regionOf('side-delts').id).toBe('shoulders')
    expect(regionOf('tibialis')).toBeNull()
  })

  it('a sore part leaves every lift that trains it first out of the day', () => {
    const r = adaptPlannedSession(push(), { tierMinutes: 60, excludedMuscles: REGIONS.find(x => x.id === 'shoulders').muscles }, TODAY)
    expect(ids(r)).not.toContain(OHP)
    expect(ids(r)).not.toContain(RAISE)
    expect(ids(r)).toContain(BENCH)
  })
})
