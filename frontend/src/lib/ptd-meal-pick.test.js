import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { ALLERGIES, DIETS, LIKED_FOODS } from './onboarding-v2.js'
import { FIXED_MEAL, PTD_MEALS, mealPick, mealsFitting, prescribeNextMeal } from './ptd-meal-pick.js'

const MEAT = ['chicken', 'beef', 'lamb']
const ANIMAL = [...MEAT, 'fish', 'eggs', 'yoghurt', 'cheese']
const STARCH = ['rice', 'bread', 'pasta', 'potatoes', 'oats', 'fruit', 'dates', 'lentils', 'hummus']
// Every subset of the six allergies, so the rules are checked against every combination.
const ALLERGY_SETS = Array.from({ length: 1 << ALLERGIES.length }, (_, m) => ALLERGIES.filter((_, i) => m & (1 << i)))
const days = n => Array.from({ length: n }, (_, i) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10))

describe('the PTD pick table', () => {
  it('speaks the app\'s own vocabulary: liked foods, diets and allergies it knows', () => {
    for (const m of PTD_MEALS) {
      expect(m.foods.length, m.id).toBeGreaterThan(0)
      for (const f of m.foods) expect(LIKED_FOODS, m.id).toContain(f)
      for (const d of m.diets) expect(DIETS, m.id).toContain(d)
      for (const a of m.allergens) expect(ALLERGIES, m.id).toContain(a)
    }
    expect(new Set(PTD_MEALS.map(m => m.id)).size).toBe(PTD_MEALS.length)
  })

  it('lists the allergy a food carries', () => {
    const needs = { eggs: 'eggs', bread: 'gluten', pasta: 'gluten', oats: 'gluten', yoghurt: 'dairy', cheese: 'dairy', nuts: 'nuts' }
    for (const m of PTD_MEALS) for (const f of m.foods) if (needs[f]) expect(m.allergens, m.id + ' ' + f).toContain(needs[f])
  })

  it('only claims a diet its foods keep to', () => {
    for (const m of PTD_MEALS) {
      const has = list => m.foods.some(f => list.includes(f))
      if (m.diets.includes('vegetarian')) expect(has([...MEAT, 'fish']), m.id).toBe(false)
      if (m.diets.includes('vegan')) expect(has(ANIMAL) || m.allergens.includes('shellfish'), m.id).toBe(false)
      if (m.diets.includes('pescatarian')) expect(has(MEAT), m.id).toBe(false)
      if (m.diets.includes('keto')) expect(has(STARCH), m.id).toBe(false)
      if (m.allergens.includes('shellfish')) expect(m.diets.some(d => d === 'vegetarian' || d === 'vegan'), m.id).toBe(false)
      expect(m.diets, m.id).toContain('none')
    }
  })

  it('reads plainly, with no numbers to trust and no em dashes', () => {
    for (const m of PTD_MEALS) for (const s of [m.title, m.line]) {
      expect(s, m.id).toMatch(/^[A-Z]/)
      expect(s, m.id).not.toMatch(/[—–]/)
      if (m.id !== FIXED_MEAL.id) expect(s, m.id).not.toMatch(/\d|kcal|calorie|protein|macro/i)
    }
  })

  it('shows a photo only where the photo is of that meal, and the file is there', () => {
    for (const m of PTD_MEALS.filter(m => m.img)) expect(existsSync(resolve(process.cwd(), 'public/brand', m.img)), m.img).toBe(true)
    expect(FIXED_MEAL).toMatchObject({ id: 'chicken-bowl', img: 'meal_chicken_bowl.jpg', title: 'Dubai grill chicken bowl',
      line: 'Grilled chicken, rice and greens. High in protein and easy to log.' })
  })

  it('has a meal for every diet with any set of allergies', () => {
    for (const diet of DIETS) for (const allergies of ALLERGY_SETS)
      expect(mealsFitting({ diet, allergies }).length, diet + ' ' + allergies).toBeGreaterThan(0)
  })
})

describe('the PTD pick', () => {
  it('keeps today\'s fixed card for a member with no liked foods saved', () => {
    expect(mealPick({ today: '2026-11-30' })).toBe(FIXED_MEAL)
    expect(mealPick({ liked: [], diet: 'none', allergies: [], today: '2026-12-01' })).toBe(FIXED_MEAL)
    expect(mealPick({ liked: ['pizza'], diet: 'halal', today: '2026-12-01' })).toBe(FIXED_MEAL)
  })

  it('picks a meal made with something the member likes', () => {
    for (const d of days(20)) {
      const m = mealPick({ liked: ['lamb'], today: d })
      expect(m.foods).toContain('lamb')
      const n = mealPick({ liked: ['eggs', 'oats'], today: d })
      expect(n.foods.some(f => f === 'eggs' || f === 'oats')).toBe(true)
    }
  })

  it('holds for the whole day and moves on the next', () => {
    const liked = ['chicken', 'rice', 'salad', 'fish']
    expect(mealPick({ liked, today: '2026-11-30' })).toBe(mealPick({ liked: [...liked].reverse(), today: '2026-11-30' }))
    const seen = days(7).map(today => mealPick({ liked, today }).id)
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1])
  })

  it('never shows a meal with an allergy food in it or one that breaks the diet', () => {
    const likedSets = [[], ['chicken'], ['eggs', 'bread'], ['yoghurt', 'nuts', 'fruit'], ['salad'], LIKED_FOODS]
    for (const diet of DIETS) for (const allergies of ALLERGY_SETS) for (const liked of likedSets) for (const today of days(4)) {
      const m = mealPick({ liked, diet, allergies, today })
      if (diet !== 'none') expect(m.diets, m.id + ' ' + diet).toContain(diet)
      for (const a of allergies) expect(m.allergens, m.id + ' ' + a).not.toContain(a)
    }
  })

  it('a vegan with no liked foods saved is not shown the chicken bowl', () => {
    const m = mealPick({ diet: 'vegan', today: '2026-11-30' })
    expect(m.id).not.toBe(FIXED_MEAL.id)
    expect(m.diets).toContain('vegan')
  })

  it('ignores a liked food the diet rules out, and still picks a meal that fits', () => {
    const m = mealPick({ liked: ['chicken'], diet: 'vegetarian', today: '2026-11-30' })
    expect(m.foods).not.toContain('chicken')
    expect(m.diets).toContain('vegetarian')
  })

  it('reads a broken diet or allergy list as none given', () => {
    expect(mealPick({ liked: ['lamb'], diet: 'rocket', allergies: 'nuts', today: '2026-11-30' }).foods).toContain('lamb')
  })

  it('prescribeNextMeal respects meal window hours, allergies, diet, and remaining protein', () => {
    const morning = prescribeNextMeal({ diet: 'none', allergies: ['dairy'], liked: ['eggs'], today: '2026-12-03', hour: 8, remainingProtein: 45, remainingKcal: 650 })
    expect(morning.slot).toBe('breakfast')
    expect(morning.meal.allergens).not.toContain('dairy')
    expect(morning.needProtein).toBe(true)

    const evening = prescribeNextMeal({ diet: 'vegan', allergies: ['nuts'], liked: ['lentils'], today: '2026-12-03', hour: 19, remainingProtein: 10, remainingKcal: 400 })
    expect(evening.slot).toBe('dinner')
    expect(evening.meal.diets).toContain('vegan')
    expect(evening.meal.allergens).not.toContain('nuts')
    expect(evening.needProtein).toBe(false)
  })
})
