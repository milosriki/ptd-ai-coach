import { describe, expect, it } from 'vitest'
import { FLAVORS, READINESS, briefFor, dayPart, firstMission, flavorOf, nextFlavor, readinessOf, readinessPercent, ringsFor } from './ptd-today.js'

describe('the three atmospheres', () => {
  it('teal is the dark theme, the other two the member\'s pick by day', () => {
    expect(flavorOf('dark', 'apricot')).toBe('teal')
    expect(flavorOf('light', 'apricot')).toBe('apricot')
    expect(flavorOf('light', undefined)).toBe('sky')
    expect(flavorOf('light', 'junk')).toBe('sky')
  })
  it('cycle sky, apricot, teal and back, as the settings each takes', () => {
    expect(FLAVORS).toEqual(['sky', 'apricot', 'teal'])
    expect(nextFlavor('sky')).toEqual({ theme: 'light', flavor: 'apricot', id: 'apricot' })
    expect(nextFlavor('apricot')).toEqual({ theme: 'dark', flavor: null, id: 'teal' })
    expect(nextFlavor('teal')).toEqual({ theme: 'light', flavor: 'sky', id: 'sky' })
    expect(nextFlavor('junk').id).toBe('sky')
  })
})

describe('the greeting', () => {
  it('follows the clock', () => {
    expect(dayPart(6)).toBe('morning')
    expect(dayPart(12)).toBe('afternoon')
    expect(dayPart(17)).toBe('afternoon')
    expect(dayPart(18)).toBe('evening')
    expect(dayPart(23)).toBe('evening')
  })
})

describe('readiness', () => {
  it('reads the slider as recover, steady or primed, with the session length each asks for', () => {
    expect(readinessOf(0).id).toBe('recover')
    expect(readinessOf(0.64).id).toBe('recover')
    expect(readinessOf(0.65).id).toBe('steady')
    expect(readinessOf(1.34).id).toBe('steady')
    expect(readinessOf(1.35).id).toBe('primed')
    expect(readinessOf(9).id).toBe('primed')
    expect(READINESS.map(r => r.minutes)).toEqual([20, 30, 45])
  })
  it('draws 30 to 100 percent', () => {
    expect(readinessPercent(0)).toBe(30)
    expect(readinessPercent(1)).toBe(65)
    expect(readinessPercent(2)).toBe(100)
    expect(readinessPercent(-4)).toBe(30)
  })
})

describe('the three rings', () => {
  it('draw what is known', () => {
    const [fuel, strength, recovery] = ringsFor({ fuel: { kcal: 800, target: { kcal: 2200 } }, tally: { done: 2, planned: 4 }, readiness: 2 })
    expect(fuel).toMatchObject({ id: 'fuel', known: true, value: 1400, over: false })
    expect(fuel.progress).toBeCloseTo(800 / 2200)
    expect(strength).toMatchObject({ id: 'strength', known: true, progress: 0.5, done: 2, planned: 4 })
    expect(recovery).toMatchObject({ id: 'recovery', known: true, value: 100, level: 'primed' })
  })
  it('stay empty rather than guess when a figure is missing', () => {
    const [fuel, strength, recovery] = ringsFor({})
    expect(fuel).toMatchObject({ known: false, value: null, progress: 0 })
    expect(strength).toMatchObject({ known: false, progress: 0 })
    expect(recovery).toMatchObject({ known: false, value: null, level: null })
    expect(ringsFor({ fuel: { kcal: 500 } })[0].known).toBe(false)
  })
  it('going over the target fills the ring and says so, without a negative figure', () => {
    const [fuel] = ringsFor({ fuel: { kcal: 2500, target: { kcal: 2200 } } })
    expect(fuel).toMatchObject({ progress: 1, value: 0, over: true })
  })
  it('a week with workouts but no plan is a full ring', () => {
    expect(ringsFor({ tally: { done: 2, planned: 0 } })[1]).toMatchObject({ known: true, progress: 1 })
  })
})

describe('the coach brief', () => {
  it('is two sentences, food then training, from real figures only', () => {
    const [food, train] = briefFor({ fuel: { kcal: 900, protein: 80, target: { kcal: 2200, protein: 165 } }, session: 'Upper power' })
    expect(food).toEqual(['{0} g of protein to go today.', '85'])
    expect(train).toEqual(['{0} is up next when you are ready.', 'Upper power'])
  })
  it('covers a day with no meals, a reached target, a rest day, a done and a running session', () => {
    expect(briefFor({})[0][0]).toMatch(/No meals logged/)
    expect(briefFor({ fuel: { kcal: 2000, protein: 170, target: { kcal: 2200, protein: 165 } } })[0][0]).toMatch(/Protein target reached/)
    expect(briefFor({ fuel: { kcal: 2000, target: { kcal: 2200 } } })[0]).toEqual(['{0} kcal left for today.', '200'])
    expect(briefFor({ restDay: true })[1][0]).toMatch(/No session planned/)
    expect(briefFor({ session: 'Legs', done: true })[1][0]).toMatch(/done/)
    expect(briefFor({ session: 'Legs', active: true })[1][0]).toMatch(/running/)
  })
  it('speaks plainly: no em dashes', () => {
    for (const args of [{}, { restDay: true }, { session: 'A', done: true }, { fuel: { kcal: 1, protein: 1, target: { kcal: 2, protein: 2 } }, session: 'A' }])
      for (const [s] of briefFor(args)) expect(s).not.toMatch(/[—–]/)
    for (const r of READINESS) expect(r.advice).not.toMatch(/[—–]/)
  })
})

describe('the day-1 mission', () => {
  const steps = m => m.steps.map(s => [s.id, s.done, s.to])

  it('starts for a member with no workout and no meal day: two open steps, into Food and Train', () => {
    const m = firstMission({ workouts: 0, mealDays: 0, started: undefined })
    expect(m.show).toBe(true)
    expect(m.start).toBe(true)
    expect(steps(m)).toEqual([['meal', false, '/food'], ['session', false, '/plan']])
  })

  it('once started it is not started again', () => {
    expect(firstMission({ workouts: 0, mealDays: 0, started: '2026-11-30' })).toMatchObject({ show: true, start: false })
  })

  it('ticks the step that is done and stays for the other one', () => {
    const meal = firstMission({ workouts: 0, mealDays: 1, started: '2026-11-30' })
    expect(meal.show).toBe(true)
    expect(steps(meal)).toEqual([['meal', true, '/food'], ['session', false, '/plan']])
    const session = firstMission({ workouts: 2, mealDays: 0, started: '2026-11-30' })
    expect(session.show).toBe(true)
    expect(steps(session)).toEqual([['meal', false, '/food'], ['session', true, '/plan']])
  })

  it('goes away when both are done', () => {
    expect(firstMission({ workouts: 1, mealDays: 1, started: '2026-11-30' })).toMatchObject({ show: false, start: false })
  })

  it('is never started for a member who already trains or already logs meals', () => {
    expect(firstMission({ workouts: 40, mealDays: 0, started: undefined })).toMatchObject({ show: false, start: false })
    expect(firstMission({ workouts: 0, mealDays: 3, started: undefined })).toMatchObject({ show: false, start: false })
  })

  it('reads a missing or broken count as none', () => {
    expect(firstMission()).toMatchObject({ show: true, start: true })
    expect(firstMission({ workouts: undefined, mealDays: NaN, started: null })).toMatchObject({ show: true, start: true })
  })
})
