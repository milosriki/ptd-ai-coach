import { describe, expect, it } from 'vitest'
import { HIGH_SCORE, countEndedFast, countSavedMeal, savedMealScore } from './ptd-badge-counts.js'
import { draftFromMeal, healthScore, mealPayload, parseMealText } from './nutrition-studio.js'
import { badgesFor } from './ptd-habit.js'

// A meal as the nutrition service hands it back once stored: the payload that was sent, with an id.
const saved = (words, id = 'm1') => ({ id, ...mealPayload(parseMealText(words)) })
const HOUR = 3600000
const NOW = Date.parse('2026-11-30T12:00:00Z')

describe('savedMealScore', () => {
  it('is the figure the Food room shows on the meal', () => {
    const meal = saved('two eggs on toast')
    expect(savedMealScore(meal)).toBe(healthScore(draftFromMeal(meal).rows).score)
    expect(savedMealScore(meal)).toBe(8)
    expect(savedMealScore(saved('pizza and beer'))).toBe(6)
  })

  it('is null for a meal stored without rows, which the Food room does not score', () => {
    expect(savedMealScore({ id: 'm2', title: 'Lunch', kcal: 500, protein_g: 30 })).toBeNull()
    expect(savedMealScore({ id: 'm3', title: 'Lunch', items: [] })).toBeNull()
    expect(savedMealScore(null)).toBeNull()
  })
})

describe('countSavedMeal', () => {
  it('counts a meal scored 8 or higher, and remembers which meal it was', () => {
    expect(HIGH_SCORE).toBe(8)
    expect(countSavedMeal({}, saved('two eggs on toast'))).toEqual({ ptdHighScoreMeals: 1, ptdScoredMeals: ['m1'] })
  })

  it('carries on from the count so far', () => {
    const S = { ptdHighScoreMeals: 1, ptdScoredMeals: ['m1'] }
    expect(countSavedMeal(S, saved('eggs', 'm2'))).toEqual({ ptdHighScoreMeals: 2, ptdScoredMeals: ['m1', 'm2'] })
  })

  it('does not count a meal scored under 8, or one with no score', () => {
    expect(countSavedMeal({}, saved('pizza and beer'))).toBeNull()
    expect(countSavedMeal({}, { id: 'm4', title: 'Lunch', kcal: 500 })).toBeNull()
    expect(countSavedMeal({}, null)).toBeNull()
  })

  it('counts one meal once, however often it is handed in', () => {
    const meal = saved('eggs', 'm7')
    const S = { ...countSavedMeal({}, meal) }
    expect(S.ptdHighScoreMeals).toBe(1)
    expect(countSavedMeal(S, meal)).toBeNull()
    expect(countSavedMeal(S, { ...meal, id: 7 })).not.toBeNull() // another meal
    expect(countSavedMeal({ ptdHighScoreMeals: 1, ptdScoredMeals: ['7'] }, { ...meal, id: 7 })).toBeNull() // ids compare as text
  })

  it('starts from 0 when the stored count is not a number', () => {
    for (const bad of [undefined, null, 'two', NaN, -3, Infinity]) {
      expect(countSavedMeal({ ptdHighScoreMeals: bad }, saved('eggs')).ptdHighScoreMeals).toBe(1)
    }
  })

  it('still counts a meal that came back without an id', () => {
    const { id, ...meal } = saved('eggs')
    expect(countSavedMeal({ ptdHighScoreMeals: 1, ptdScoredMeals: ['m1'] }, meal)).toEqual({ ptdHighScoreMeals: 2, ptdScoredMeals: ['m1'] })
  })

  it('keeps the newest 200 meal ids', () => {
    const S = { ptdHighScoreMeals: 200, ptdScoredMeals: Array.from({ length: 200 }, (_, i) => 'old' + i) }
    const next = countSavedMeal(S, saved('eggs', 'new'))
    expect(next.ptdHighScoreMeals).toBe(201)
    expect(next.ptdScoredMeals).toHaveLength(200)
    expect(next.ptdScoredMeals.at(-1)).toBe('new')
    expect(next.ptdScoredMeals).not.toContain('old0')
  })

  it('two such meals open Clean precision', () => {
    let S = {}
    S = { ...S, ...countSavedMeal(S, saved('eggs', 'a')) }
    expect(badgesFor({ highScoreMeals: S.ptdHighScoreMeals }).find(b => b.id === 'clean-precision').unlocked).toBe(false)
    S = { ...S, ...countSavedMeal(S, saved('two eggs on toast', 'b')) }
    expect(badgesFor({ highScoreMeals: S.ptdHighScoreMeals }).find(b => b.id === 'clean-precision').unlocked).toBe(true)
  })
})

describe('countEndedFast', () => {
  const running = hours => ({ ptdFast: { plan: '16:8', startedAt: NOW - hours * HOUR } })

  it('counts a fast that is ended once its hours are done', () => {
    expect(countEndedFast(running(16), { plan: '16:8', startedAt: 0 }, NOW)).toEqual({ ptdFastsDone: 1 })
    expect(countEndedFast({ ...running(20), ptdFastsDone: 4 }, { plan: '16:8', startedAt: 0 }, NOW)).toEqual({ ptdFastsDone: 5 })
  })

  it('does not count a fast ended early', () => {
    expect(countEndedFast(running(15.9), { plan: '16:8', startedAt: 0 }, NOW)).toBeNull()
  })

  it('goes by the hours of the plan the fast is on', () => {
    const S = { ptdFast: { plan: '12:12', startedAt: NOW - 13 * HOUR } }
    expect(countEndedFast(S, { plan: '12:12', startedAt: 0 }, NOW)).toEqual({ ptdFastsDone: 1 })
    expect(countEndedFast({ ptdFast: { plan: '18:6', startedAt: NOW - 13 * HOUR } }, { plan: '18:6', startedAt: 0 }, NOW)).toBeNull()
  })

  it('does not count when no fast was running', () => {
    expect(countEndedFast({}, { plan: '16:8', startedAt: NOW }, NOW)).toBeNull()
    expect(countEndedFast({ ptdFast: { plan: '16:8', startedAt: 0 } }, { plan: '16:8', startedAt: 0 }, NOW)).toBeNull()
  })

  it('does not count a change of plan while the same fast runs on', () => {
    expect(countEndedFast(running(17), { plan: '18:6', startedAt: NOW - 17 * HOUR }, NOW)).toBeNull()
  })

  it('counts one fast once: after it is ended there is nothing left to count', () => {
    let S = running(17)
    const ended = { plan: '16:8', startedAt: 0 }
    S = { ...S, ...countEndedFast(S, ended, NOW), ptdFast: ended }
    expect(S.ptdFastsDone).toBe(1)
    expect(countEndedFast(S, ended, NOW)).toBeNull()
  })

  it('counts a finished fast that a new start replaces', () => {
    expect(countEndedFast(running(17), { plan: '16:8', startedAt: NOW }, NOW)).toEqual({ ptdFastsDone: 1 })
  })

  it('starts from 0 when the stored count is not a number', () => {
    for (const bad of [undefined, null, 'x', NaN, -1]) {
      expect(countEndedFast({ ...running(17), ptdFastsDone: bad }, { plan: '16:8', startedAt: 0 }, NOW)).toEqual({ ptdFastsDone: 1 })
    }
  })

  it('five such fasts open Fasting discipline', () => {
    let S = {}
    for (let i = 0; i < 5; i++) {
      S = { ...S, ptdFast: { plan: '16:8', startedAt: NOW - 17 * HOUR } }
      expect(badgesFor({ fastsDone: S.ptdFastsDone }).find(b => b.id === 'fasting-discipline').unlocked).toBe(false)
      const ended = { plan: '16:8', startedAt: 0 }
      S = { ...S, ...countEndedFast(S, ended, NOW), ptdFast: ended }
    }
    expect(S.ptdFastsDone).toBe(5)
    expect(badgesFor({ fastsDone: S.ptdFastsDone }).find(b => b.id === 'fasting-discipline').unlocked).toBe(true)
  })
})
