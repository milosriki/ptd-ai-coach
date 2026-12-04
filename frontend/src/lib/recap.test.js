import { describe, expect, test } from 'vitest'
import { recapPeriod, recapOf, recapDue, foodWeekOf, foodLineOf } from './recap.js'

const BENCH = '0025'
const wk = (d, n = 3, prs = []) => ({ id: 'w' + d, d, start: new Date(d + 'T10:00:00').getTime(), end: new Date(d + 'T11:00:00').getTime(), prs, entries: [{ id: BENCH, target: { mode: 'reps' }, sets: Array.from({ length: n }, () => ({ w: 100, r: 5, done: true })) }] })
const S = extra => ({ unit: 'kg', weekStart: 1, bodyweight: [], workouts: [wk('2026-10-20'), wk('2026-10-22', 3, [BENCH]), wk('2026-09-15')], ...extra })

describe('week and month recap', () => {
  test('a Monday looks back on last week, the 1st on last month, other days on nothing', () => {
    expect(recapPeriod(S(), '2026-10-26')).toEqual({ kind: 'week', from: '2026-10-19', to: '2026-10-25', key: 'w:2026-10-19' })
    expect(recapPeriod(S(), '2026-10-01')).toEqual({ kind: 'month', from: '2026-09-01', to: '2026-09-30', key: 'm:2026-09' })
    expect(recapPeriod(S(), '2026-10-28')).toBe(null)
    // a Sunday week start
    expect(recapPeriod(S({ weekStart: 0 }), '2026-10-25').kind).toBe('week')
  })
  test('the numbers are the report’s: workouts, volume, sets, PRs and the top muscle', () => {
    const r = recapOf(S(), recapPeriod(S(), '2026-10-26'), '2026-10-26')
    expect(r).toMatchObject({ kind: 'week', workouts: 2, volume: 3000, sets: 6, prs: 1, days: 2 })
    expect(r.top.slug).toBe('chest')
  })
  test('off, put away or a week without a workout: no card', () => {
    expect(recapDue(S(), '2026-10-26')).toBeTruthy()
    expect(recapDue(S({ recap: false }), '2026-10-26')).toBe(null)
    expect(recapDue(S({ recapSeen: 'w:2026-10-19' }), '2026-10-26')).toBe(null)
    expect(recapDue(S({ workouts: [] }), '2026-10-26')).toBe(null)
  })
})

// A member's food week beside the training one: the three numbers the reference app reports.
describe('the food week', () => {
  const period = { kind: 'week', from: '2026-10-19', to: '2026-10-25', key: 'w:2026-10-19' }
  const day = (date, kcal, protein, logged = true) => ({ date, kcal, protein, target: { kcal: 2000, protein: 150 }, logged })
  test('counts the days logged, the days the protein goal was met, and the daily average of logged days', () => {
    const days = [day('2026-10-19', 1900, 160), day('2026-10-20', 2100, 120), day('2026-10-21', 0, 0, false), day('2026-10-22', 2000, 150)]
    expect(foodWeekOf(days, period)).toEqual({ logged: 3, proteinDays: 2, avgKcal: 2000 })
  })
  test('leaves out days outside the stretch and days with nothing logged', () => {
    const days = [day('2026-10-18', 3000, 200), day('2026-10-26', 3000, 200), day('2026-10-23', 1800, 100), day('2026-10-24', 0, 0, true)]
    expect(foodWeekOf(days, period)).toEqual({ logged: 1, proteinDays: 0, avgKcal: 1800 })
  })
  test('is nothing at all when no day was logged, or the feed is missing', () => {
    expect(foodWeekOf([day('2026-10-21', 0, 0, false)], period)).toBe(null)
    expect(foodWeekOf(null, period)).toBe(null)
    expect(foodWeekOf([{ date: '2026-10-21', kcal: 'x' }], period)).toBe(null)
  })
  test('a day without a protein target cannot meet one', () => {
    expect(foodWeekOf([{ date: '2026-10-21', kcal: 1500, protein: 300, logged: true }], period)).toEqual({ logged: 1, proteinDays: 0, avgKcal: 1500 })
  })
})

// The food week's one line on the shared picture (lib/recap-card.js): static words with the
// numbers placed in, "of 7 days" so that one day reads as well as five without a plural key.
describe('the food line for the picture', () => {
  const period = { kind: 'week', from: '2026-10-19', to: '2026-10-25', key: 'w:2026-10-19' }
  test('the days logged out of the week, and the days at the protein goal', () => {
    expect(foodLineOf({ logged: 5, proteinDays: 4, avgKcal: 2000 }, period)).toBe('Food: 5 of 7 days logged, 4 at the protein goal')
    expect(foodLineOf({ logged: 1, proteinDays: 0, avgKcal: 1800 }, period)).toBe('Food: 1 of 7 days logged, 0 at the protein goal')
  })
  test('the translator and the number format are the caller\'s', () => {
    const t = (s, ...a) => '<' + a.reduce((v, x, i) => v.replace('{' + i + '}', x), s) + '>'
    expect(foodLineOf({ logged: 5, proteinDays: 4 }, period, { t, num: n => '#' + n })).toBe('<Food: #5 of #7 days logged, #4 at the protein goal>')
  })
  test('no food week, no line', () => {
    expect(foodLineOf(null, period)).toBe(null)
    expect(foodLineOf(undefined, period)).toBe(null)
  })
})
