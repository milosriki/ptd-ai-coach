import { describe, expect, it } from 'vitest'
import { RESTORE_EVERY_DAYS, RESTORE_MEALS, RESTORE_MIN_STREAK, restoreAfterMeal, restoreState, restoredDaysOf, restoresOf, shieldCover, todayMealCount, withRestore } from './ptd-restore.js'
import { habitWalk } from './ptd-habit.js'

// 20, 21 active; 22 a shield; 23 active; 24 the last shield; 25 active; 26 missed with none left.
// The streak was 4 at the end of the 25th and broke on the 26th.
const BROKE = ['2026-11-20', '2026-11-21', '2026-11-23', '2026-11-25']
const TODAY = '2026-11-27'
const state = (over = {}) => restoreState({ activeDays: BROKE, today: TODAY, ...over })

describe('the restore rule', () => {
  it('is three meals, a streak of 3 or more, once in 30 days', () => {
    expect([RESTORE_MEALS, RESTORE_MIN_STREAK, RESTORE_EVERY_DAYS]).toEqual([3, 3, 30])
  })

  it('offers the day after a streak of 3 or more ended on a missed day with no shield left', () => {
    expect(state({ mealsToday: 1 })).toEqual({ kind: 'offer', day: '2026-11-26', n: 4, meals: 1, ready: false })
  })

  it('counts today\'s meals up to three, and is ready at three', () => {
    expect(state({ mealsToday: 0 })).toMatchObject({ kind: 'offer', meals: 0, ready: false })
    expect(state({ mealsToday: 3 })).toMatchObject({ kind: 'offer', meals: 3, ready: true })
    expect(state({ mealsToday: 5 })).toMatchObject({ kind: 'offer', meals: 3, ready: true })
  })

  it('without a meal count still offers, with no count and never ready', () => {
    expect(state()).toEqual({ kind: 'offer', day: '2026-11-26', n: 4, meals: null, ready: false })
    expect(state({ mealsToday: 'x' })).toMatchObject({ meals: null, ready: false })
  })

  it('is not offered for a streak under 3', () => {
    // 21 active; 22 a shield; 23 active; 24 the last shield; 25 breaks a streak of 2
    expect(restoreState({ activeDays: ['2026-11-21', '2026-11-23'], today: '2026-11-26', mealsToday: 3 })).toEqual({ kind: 'none' })
  })

  it('is not offered when a shield covered yesterday', () => {
    expect(restoreState({ activeDays: ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23'], today: '2026-11-25' })).toEqual({ kind: 'none' })
  })

  it('is not offered when yesterday was the flex day, or yesterday was logged', () => {
    expect(state({ flexWeekday: 4 })).toEqual({ kind: 'none' })   // 2026-11-26 is a Thursday
    expect(state({ activeDays: [...BROKE, '2026-11-26'] })).toEqual({ kind: 'none' })
  })

  it('is offered on the day after the break only', () => {
    expect(restoreState({ activeDays: BROKE, today: '2026-11-28', mealsToday: 3 })).toEqual({ kind: 'none' })
  })

  it('is gone once declined for that break', () => {
    expect(state({ declined: '2026-11-26' })).toEqual({ kind: 'none' })
    expect(state({ declined: '2026-10-01' })).toMatchObject({ kind: 'offer' })
  })

  it('is available at most once in any 30 days', () => {
    expect(state({ restores: [{ day: '2026-10-29', on: '2026-10-30' }] })).toEqual({ kind: 'none' })   // 28 days ago
    expect(state({ restores: [{ day: '2026-10-28', on: '2026-10-29' }] })).toEqual({ kind: 'none' })   // 29 days ago
    expect(state({ restores: [{ day: '2026-10-27', on: '2026-10-28' }] })).toMatchObject({ kind: 'offer' })   // 30 days ago
  })

  it('once saved, says restored today and the walk carries the streak on', () => {
    const restores = withRestore([], '2026-11-26', TODAY)
    expect(restores).toEqual([{ day: '2026-11-26', on: TODAY }])
    const active = [...BROKE, TODAY]
    expect(restoreState({ activeDays: active, restores, today: TODAY, mealsToday: 3 })).toEqual({ kind: 'restored', day: '2026-11-26', n: 4 })
    expect(habitWalk({ activeDays: active, restoredDays: restoredDaysOf({ ptdRestores: restores }), today: TODAY }).streak).toBe(5)
    // the next day nothing is offered or shown
    expect(restoreState({ activeDays: active, restores, today: '2026-11-28' })).toEqual({ kind: 'none' })
  })

  it('a restore is never bought: nothing here takes or names a payment', () => {
    expect(Object.keys(state({ mealsToday: 1 }))).toEqual(['kind', 'day', 'n', 'meals', 'ready'])
  })
})

describe('the saved restores', () => {
  it('keeps only well-formed entries whose day is the day before the restore', () => {
    const S = { ptdRestores: [{ day: '2026-11-26', on: '2026-11-27' }, { day: '2026-11-20', on: '2026-11-25' }, { day: 'junk', on: '2026-11-27' }, null, 'x'] }
    expect(restoresOf(S)).toEqual([{ day: '2026-11-26', on: '2026-11-27' }])
    expect(restoredDaysOf(S)).toEqual(['2026-11-26'])
    expect(restoresOf(undefined)).toEqual([])
    expect(restoredDaysOf({ ptdRestores: 'nope' })).toEqual([])
  })

  it('adds one restore without doubling it, newest 24 kept', () => {
    const once = withRestore([{ day: '2026-11-26', on: '2026-11-27' }], '2026-11-26', '2026-11-27')
    expect(once).toHaveLength(1)
    const many = Array.from({ length: 30 }, (_, i) => withRestore([], `2025-01-${String(i + 1).padStart(2, '0')}`, `2025-01-${String(i + 2).padStart(2, '0')}`)[0])
    expect(withRestore(many, '2026-11-26', '2026-11-27')).toHaveLength(24)
    expect(withRestore(many, '2026-11-26', '2026-11-27').at(-1)).toEqual({ day: '2026-11-26', on: '2026-11-27' })
  })
})

describe('shieldCover: the day after a shield was used', () => {
  it('says how many shields are left and the streak when yesterday was covered', () => {
    const habit = habitWalk({ activeDays: ['2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23'], today: '2026-11-25' })
    expect(shieldCover(habit, '2026-11-25')).toEqual({ shields: 1, streak: 4 })
  })
  it('is null when yesterday was not a shield day', () => {
    expect(shieldCover(habitWalk({ activeDays: ['2026-11-24'], today: '2026-11-25' }), '2026-11-25')).toBeNull()
    expect(shieldCover(null, '2026-11-25')).toBeNull()
  })
})

describe('todayMealCount: from the food day the app already loads', () => {
  it('is the number of meals in today\'s answer', () => {
    expect(todayMealCount({ linked: true, date: TODAY, meals: [{ id: 1 }, { id: 2 }] }, TODAY)).toBe(2)
    expect(todayMealCount({ linked: true, meals: [] }, TODAY)).toBe(0)
  })
  it('is null when there is no answer, it is not linked, it is another day or has no meal list', () => {
    expect(todayMealCount(null, TODAY)).toBeNull()
    expect(todayMealCount({ linked: false, meals: [] }, TODAY)).toBeNull()
    expect(todayMealCount({ linked: true, date: '2026-11-26', meals: [{}] }, TODAY)).toBeNull()
    expect(todayMealCount({ linked: true }, TODAY)).toBeNull()
  })
})

// The Food room completes a restore as soon as the third meal of the day is saved, without the
// member having to open Progress (restoreAfterMeal).
describe('restoreAfterMeal', () => {
  const S = { workouts: BROKE.map(d => ({ id: d, d, entries: [] })) }
  const day = n => ({ linked: true, date: TODAY, meals: Array.from({ length: n }, (_, i) => ({ id: 'm' + i })) })

  it('saves the restore at the third meal of the day after the break', () => {
    expect(restoreAfterMeal(S, day(3), TODAY)).toEqual([{ day: '2026-11-26', on: TODAY }])
  })

  it('saves nothing before the third meal, without a count, or when there is nothing to restore', () => {
    expect(restoreAfterMeal(S, day(2), TODAY)).toBe(null)
    expect(restoreAfterMeal(S, null, TODAY)).toBe(null)
    expect(restoreAfterMeal({ workouts: [] }, day(3), TODAY)).toBe(null)
  })

  it('saves nothing after the member chose a new streak', () => {
    expect(restoreAfterMeal({ ...S, ptdRestoreDeclined: '2026-11-26' }, day(3), TODAY)).toBe(null)
  })
})
