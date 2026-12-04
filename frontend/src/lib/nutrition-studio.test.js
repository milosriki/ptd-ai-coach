import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  FAST_PLANS, FAT_CHIPS, RECIPES, ROLLOVER_CAP, STAPLE_COUNT, WATER_STEP_ML,
  addFatChip, addWater, calorieBudget, caloriesView, dailyScore, draftFromAnalyzed, draftFromMeal, draftFromRecipe,
  fastingState, goalOf, healthScore, hoursMinutes, litres, macroView, makeRow, mealPayload, mealTotals, parseMealText,
  previousFoodData, provenanceOf, quickFix, recipeTotals, recipesFor, removeRow, rowTotals, scoreGate, setPortion,
  shiftDate, slotAt, stepFor, stepPortion, waterOn, weekStrip, weeklyBank, yesterdayUnused,
} from './nutrition-studio.js'

const r1 = v => Math.round(v * 10) / 10
// The meal the reference engine's tests are built on: stuffed chicken breast and broccoli.
const chickenPlate = () => [
  makeRow({ name: 'Stuffed chicken breast', unit: 'g', qty: 190, baseQty: 190, kcal: 300, protein_g: 54, carbs_g: 2, fat_g: 8, sodium_mg: 320 }),
  makeRow({ name: 'Steamed broccoli', unit: 'cup', qty: 1.5, baseQty: 1.5, kcal: 52, protein_g: 4, carbs_g: 9, fat_g: 0.6, fibre_g: 4.5, sugar_g: 2, sodium_mg: 40 }),
  makeRow({ name: 'Avocado', unit: 'g', qty: 30, baseQty: 30, kcal: 48, protein_g: 0.6, carbs_g: 2.6, fat_g: 4.4, fibre_g: 2, sugar_g: 0.2, sodium_mg: 2 }),
]
const TARGETS = { kcal: 2200, protein_g: 170, carbs_g: 220, fat_g: 70 }

describe('a meal is the sum of its rows', () => {
  it('adds each row, rounded to a tenth, with nothing left over', () => {
    const rows = chickenPlate()
    const t = mealTotals(rows)
    for (const m of ['kcal', 'protein_g', 'carbs_g', 'fat_g']) {
      expect(t[m]).toBeCloseTo(r1(rows.reduce((a, r) => a + rowTotals(r)[m], 0)), 5)
    }
    expect(t.kcal).toBe(400)
    expect(t.protein_g).toBe(58.6)
    expect(t.net_carbs_g).toBe(r1(t.carbs_g - t.fibre_g))
  })

  it('still adds up after any portion is changed, in odd steps too', () => {
    let rows = chickenPlate()
    for (const qty of [0, 37, 133.33, 190, 512]) {
      rows = setPortion(rows, rows[0].id, qty)
      const t = mealTotals(rows)
      expect(t.kcal).toBeCloseTo(r1(rows.reduce((a, r) => a + rowTotals(r).kcal, 0)), 5)
      expect(t.fat_g).toBeCloseTo(r1(rows.reduce((a, r) => a + rowTotals(r).fat_g, 0)), 5)
    }
    expect(rowTotals(setPortion(rows, rows[0].id, 95)[0]).kcal).toBe(150)
  })

  it('steps a portion by what suits its unit, never below zero, and removes a row', () => {
    expect([stepFor('g'), stepFor('tbsp'), stepFor('piece'), stepFor('cup')]).toEqual([10, 0.5, 1, 0.5])
    let rows = chickenPlate()
    rows = stepPortion(rows, rows[0].id, 1)
    expect(rows[0].qty).toBe(200)
    rows = setPortion(rows, rows[2].id, 5)
    rows = stepPortion(rows, rows[2].id, -1)
    expect(rows[2].qty).toBe(0)
    expect(removeRow(rows, rows[1].id).map(r => r.name)).toEqual(['Stuffed chicken breast', 'Avocado'])
    expect(stepPortion(rows, 'nobody', 1)).toBe(rows)
  })

  it('an empty meal is all zeros', () => {
    expect(mealTotals([])).toMatchObject({ kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, net_carbs_g: 0 })
    expect(mealTotals(undefined).kcal).toBe(0)
  })
})

describe('the cooking fat chips', () => {
  it('are oil 119, butter 102 and sauce 90', () => {
    expect(FAT_CHIPS.map(c => [c.id, c.kcal])).toEqual([['oil', 119], ['butter', 102], ['sauce', 90]])
    const one = id => mealTotals(addFatChip([], id))
    expect(one('oil')).toMatchObject({ kcal: 119, protein_g: 0, carbs_g: 0, fat_g: 13.5 })
    expect(one('butter')).toMatchObject({ kcal: 102, protein_g: 0.1, fat_g: 11.5 })
    expect(one('sauce')).toMatchObject({ kcal: 90, protein_g: 0.6, carbs_g: 4, fat_g: 8 })
  })

  it('add a row and keep the meal equal to its list', () => {
    const base = chickenPlate()
    const withOil = addFatChip(base, 'oil')
    expect(withOil).toHaveLength(base.length + 1)
    expect(mealTotals(withOil).kcal).toBeCloseTo(mealTotals(base).kcal + 119, 5)
    expect(mealTotals(withOil).fat_g).toBeCloseTo(mealTotals(base).fat_g + 13.5, 5)
    expect(mealTotals(withOil).kcal).toBeCloseTo(r1(withOil.reduce((a, r) => a + rowTotals(r).kcal, 0)), 5)
  })

  it('a second tap is a second spoon on the same row; an unknown chip changes nothing', () => {
    const twice = addFatChip(addFatChip(chickenPlate(), 'oil'), 'oil')
    expect(twice).toHaveLength(4)
    expect(twice[3].qty).toBe(2)
    expect(mealTotals(twice).kcal).toBeCloseTo(400 + 238, 5)
    const rows = chickenPlate()
    expect(addFatChip(rows, 'lard')).toBe(rows)
  })
})

describe('a draft from what a photo was read as', () => {
  const analyzed = { title: 'Chicken bowl', kcal: 520, protein_g: 48, carbs_g: 40, fat_g: 14, fibre_g: 6,
    items: [{ name: 'Grilled chicken', grams: 180, kcal: 280, protein_g: 40 }, { name: 'Rice', grams: 150, kcal: 195, protein_g: 4 }, { name: 'Sauce', grams: 30, kcal: 45, protein_g: 0 }] }

  it('keeps the reading\'s totals even when its rows carry fewer numbers', () => {
    const d = draftFromAnalyzed(analyzed)
    expect(d.source).toBe('photo_ai')
    expect(d.rows.map(r => r.unit)).toEqual(['g', 'g', 'g'])
    const t = mealTotals(d.rows)
    expect(t.kcal).toBe(520)
    expect(t.protein_g).toBe(48)
    expect(t.carbs_g).toBe(40)
    expect(t.fat_g).toBe(14)
  })

  it('with no rows at all is one row carrying the whole meal', () => {
    const d = draftFromAnalyzed({ title: 'Mystery plate', kcal: 610, protein_g: 30, carbs_g: 60, fat_g: 25 })
    expect(d.rows).toHaveLength(1)
    expect(mealTotals(d.rows)).toMatchObject({ kcal: 610, protein_g: 30, carbs_g: 60, fat_g: 25 })
  })

  it('carries the tip and the hint that a label would read better', () => {
    const d = draftFromAnalyzed({ ...analyzed, coachTip: 'Good protein.', shouldUseLabelScanner: true })
    expect(d.coachTip).toBe('Good protein.')
    expect(d.labelBetter).toBe(true)
  })

  it('a stored meal opens as its rows, or as one row when it has none', () => {
    expect(draftFromMeal({ title: 'Eggs', kcal: 144, protein_g: 12.6, carbs_g: 0.8, fat_g: 9.6, source: 'voice' }).rows).toHaveLength(1)
    expect(draftFromMeal({ title: 'Bowl', kcal: 520, protein_g: 48, carbs_g: 40, fat_g: 14, items: analyzed.items }).source).toBe('manual')
  })

  it('what is stored is the rows as they stand, summed', () => {
    let d = draftFromAnalyzed(analyzed)
    d = { ...d, rows: addFatChip(setPortion(d.rows, d.rows[2].id, 0), 'oil') }
    const p = mealPayload(d, { date: '2026-11-30', slot: 'lunch' })
    expect(p.save).toBe(true)
    expect(p.items.map(i => i.name)).toEqual(['Grilled chicken', 'Rice', 'Cooking olive oil'])
    expect(p.kcal).toBeCloseTo(r1(p.items.reduce((a, i) => a + i.kcal, 0)), 5)
    expect(p.fat_g).toBeCloseTo(r1(p.items.reduce((a, i) => a + i.fat_g, 0)), 5)
    expect(p.items[0].grams).toBe(180)
    expect(p.items[2]).toMatchObject({ qty: 1, unit: 'tbsp', kcal: 119 })
    expect(p).toMatchObject({ logged_date: '2026-11-30', meal_slot: 'lunch', source: 'photo_ai', title: 'Chicken bowl' })
    expect(previousFoodData(d).items).toHaveLength(3)
    expect(previousFoodData(d).save).toBeUndefined()
  })

  it('names the meal of the day from the hour', () => {
    expect([slotAt(7), slotAt(13), slotAt(20), slotAt(16), slotAt(2)]).toEqual(['breakfast', 'lunch', 'dinner', 'snack', 'snack'])
  })
})

describe('a correction in words', () => {
  it('halves and doubles every portion', () => {
    const base = chickenPlate()
    expect(mealTotals(quickFix(base, 'half portion')).kcal).toBeCloseTo(mealTotals(base).kcal / 2, 0)
    expect(mealTotals(quickFix(base, 'Double it')).kcal).toBeCloseTo(mealTotals(base).kcal * 2, 0)
  })
  it('takes a named row out, and leaves the rest to a second look at the photo', () => {
    expect(quickFix(chickenPlate(), 'no avocado').map(r => r.name)).toEqual(['Stuffed chicken breast', 'Steamed broccoli'])
    expect(quickFix(chickenPlate(), 'remove the broccoli')).toHaveLength(2)
    expect(quickFix(chickenPlate(), 'no pineapple')).toBeNull()
    expect(quickFix(chickenPlate(), 'grilled, not fried')).toBeNull()
    expect(quickFix(chickenPlate(), '')).toBeNull()
  })
})

describe('the meal health score', () => {
  it('is 1 to 10 from five factors with three tips', () => {
    const h = healthScore(chickenPlate())
    expect(h.factors.map(f => f.id)).toEqual(['processing', 'sugar', 'netCarbs', 'sodium', 'fibre'])
    expect(h.tips).toHaveLength(3)
    // 7.2 + 0.9 (sugar) + 0.8 (fibre) + 0.5 (sodium) + 0.7 (protein) = 10.1
    expect(h.score).toBe(10)
    expect(h.factors.every(f => f.quality === 'good')).toBe(true)
    expect(h.tips).toEqual(['proteinGood', 'sugarLow', 'fibreGood'])
  })
  it('marks a sweet, salty, packaged, low-fibre meal down, and alcohol too', () => {
    const rows = [makeRow({ name: 'Bar', unit: 'piece', qty: 1, baseQty: 1, kcal: 420, protein_g: 6, carbs_g: 70, fat_g: 14, fibre_g: 1, sugar_g: 30, sodium_mg: 1100 })]
    const h = healthScore(rows, { packaged: true })
    // 7.2 - 1.6 - 0.7 - 0.8 - 0.4 = 3.7
    expect(h.score).toBe(4)
    expect(h.factors.map(f => f.quality)).toEqual(['fair', 'watch', 'watch', 'watch', 'watch'])
    expect(h.tips).toEqual(['proteinMore', 'sugarTrim', 'fibreAdd'])
    const wine = healthScore(parseMealText('glass of dry wine').rows)
    expect(wine.totals.ethanol_g).toBeGreaterThan(10)
    expect(wine.score).toBeLessThan(healthScore(chickenPlate()).score)
  })
  it('never leaves 1 to 10', () => {
    expect(healthScore([makeRow({ name: 'x', kcal: 9000, sugar_g: 900, sodium_mg: 9000, ethanol_g: 90 })]).score).toBeGreaterThanOrEqual(1)
    expect(healthScore(chickenPlate()).score).toBeLessThanOrEqual(10)
  })
  it('gives no score to a meal whose sugar, salt and fibre were never measured', () => {
    // what a photo reading often is: energy and macros only
    const bare = [makeRow({ name: 'Grilled chicken', unit: 'g', qty: 160, baseQty: 160, kcal: 264, protein_g: 40, carbs_g: 0, fat_g: 10 }),
      makeRow({ name: 'Rice', unit: 'g', qty: 150, baseQty: 150, kcal: 195, protein_g: 4, carbs_g: 43, fat_g: 0.5 })]
    const h = healthScore(bare)
    expect(h.score).toBeNull()
    expect(h.factors.filter(f => f.quality === 'unknown').map(f => f.id)).toEqual(['sugar', 'sodium', 'fibre'])
    expect(h.factors.find(f => f.id === 'sugar').value).toBeNull()
    expect(h.tips).toEqual(['proteinGood'])
    expect(healthScore([]).score).toBeNull()
  })
  it('scores on what was measured: an unmeasured figure earns nothing and costs nothing', () => {
    const rows = [makeRow({ name: 'Chicken', unit: 'g', qty: 160, baseQty: 160, kcal: 264, protein_g: 40, fat_g: 10, sodium_mg: 300 })]
    const h = healthScore(rows)
    // 7.2 + 0.5 (sodium) + 0.7 (protein) = 8.4; no sugar bonus, no fibre penalty
    expect(h.score).toBe(8)
    expect(h.factors.find(f => f.id === 'sodium').quality).toBe('good')
    expect(h.factors.find(f => f.id === 'fibre').quality).toBe('unknown')
  })
})

describe('the daily score', () => {
  it('waits for 400 kcal (men) or 300 kcal (women)', () => {
    expect([scoreGate('male'), scoreGate('female'), scoreGate(undefined)]).toEqual([400, 300, 400])
    const gated = dailyScore({ consumed: { kcal: 200, protein_g: 25, carbs_g: 15, fat_g: 5 }, targets: TARGETS, sex: 'male', goal: 'lose' })
    expect(gated).toMatchObject({ gated: true, gate: 400, toUnlock: 200, score: null })
    expect(dailyScore({ consumed: { kcal: 320, protein_g: 30, carbs_g: 30, fat_g: 8 }, targets: TARGETS, sex: 'female' }).gated).toBe(false)
    expect(dailyScore({ consumed: { kcal: 320, protein_g: 30, carbs_g: 30, fat_g: 8 }, targets: TARGETS, sex: 'male' }).gated).toBe(true)
  })

  it('never counts extra protein against you', () => {
    // 55% of the energy from protein against a plan of about 31%
    const s = dailyScore({ consumed: { kcal: 1000, protein_g: 138, carbs_g: 75, fat_g: 17 }, targets: TARGETS, sex: 'male', goal: 'lose' })
    expect(s.gated).toBe(false)
    const protein = s.components.find(c => c.id === 'protein')
    expect(protein.status).toBe('onTrack')
    expect(protein.score).toBeCloseTo(1, 3)
  })

  it('bands a component at 0.80 and 0.60, and the day at 8 and 6', () => {
    const onPlan = dailyScore({ consumed: { kcal: 1100, protein_g: 85, carbs_g: 110, fat_g: 35 }, targets: TARGETS, goal: 'lose' })
    expect(onPlan.components.every(c => c.status === 'onTrack')).toBe(true)
    expect(onPlan.score).toBeGreaterThanOrEqual(8)
    expect(onPlan.band).toBe('strong')
    expect(onPlan.weak).toBeNull()
    // nearly all carbs: protein far under its share
    const carby = dailyScore({ consumed: { kcal: 1000, protein_g: 10, carbs_g: 220, fat_g: 9 }, targets: TARGETS, goal: 'lose' })
    expect(carby.components.find(c => c.id === 'protein').status).toBe('adjust')
    expect(carby.weak).toBe('protein')
    expect(carby.score).toBeLessThan(6)
    expect(carby.band).toBe('adjust')
  })

  it('takes points off past the calorie ceiling for the goal, and for a short day only once the day is closed', () => {
    const eat = kcal => ({ kcal, protein_g: kcal * 0.31 / 4, carbs_g: kcal * 0.4 / 4, fat_g: kcal * 0.29 / 9 })
    const fine = dailyScore({ consumed: eat(2200), targets: TARGETS, goal: 'lose' })
    const over = dailyScore({ consumed: eat(2700), targets: TARGETS, goal: 'lose' })
    expect(over.over).toBe(true)
    expect(over.score).toBeLessThan(fine.score)
    expect(dailyScore({ consumed: eat(2500), targets: TARGETS, goal: 'gain' }).over).toBe(false)
    const short = eat(1200)
    expect(dailyScore({ consumed: short, targets: TARGETS, goal: 'lose', phase: 'dayClose' }).score)
      .toBeLessThan(dailyScore({ consumed: short, targets: TARGETS, goal: 'lose' }).score)
  })

  it('reads the goal from the server\'s goal type and is gated without targets', () => {
    expect([goalOf('fat_loss'), goalOf('muscle_gain'), goalOf('maintain'), goalOf(undefined)]).toEqual(['lose', 'gain', 'maintain', 'maintain'])
    expect(dailyScore({ consumed: { kcal: 900, protein_g: 60, carbs_g: 90, fat_g: 30 }, targets: {} }).gated).toBe(true)
  })
})

describe('the day\'s budget', () => {
  it('caps rollover at 200 and adds training burn only when switched on', () => {
    expect(ROLLOVER_CAP).toBe(200)
    expect(calorieBudget({ base: 2200, rollover: true, yesterdayUnused: 450, burnBack: true, burned: 300 })).toBe(2700)
    expect(calorieBudget({ base: 2200, rollover: true, yesterdayUnused: 145 })).toBe(2345)
    expect(calorieBudget({ base: 2200, rollover: false, yesterdayUnused: 450, burnBack: false, burned: 300 })).toBe(2200)
    expect(calorieBudget({ base: null })).toBeNull()
  })

  it('reads what yesterday left from the week, and nothing from a day that was not logged', () => {
    const week = [{ date: '2026-11-29', kcal: 2055, logged: true }, { date: '2026-11-28', kcal: 0, logged: false }]
    expect(yesterdayUnused(week, '2026-11-30', 2200)).toBe(145)
    expect(yesterdayUnused(week, '2026-11-29', 2200)).toBe(0)
    expect(yesterdayUnused([{ date: '2026-11-29', kcal: 2600, logged: true }], '2026-11-30', 2200)).toBe(0)
    expect(yesterdayUnused([], '2026-11-30', 2200)).toBe(0)
  })

  it('shows calories left or eaten, and going over as "over", never as a negative', () => {
    expect(caloriesView({ budget: 2345, eaten: 513 })).toMatchObject({ known: true, left: 1832, eaten: 513, over: 0 })
    expect(caloriesView({ budget: 2200, eaten: 2460 })).toMatchObject({ left: 0, over: 260, pct: 1 })
    expect(caloriesView({ budget: null, eaten: 300 })).toMatchObject({ known: false, left: null, eaten: 300 })
    expect(macroView(98, 170)).toMatchObject({ known: true, left: 72, over: 0 })
    expect(macroView(190, 170)).toMatchObject({ left: 0, over: 20, pct: 1 })
    expect(macroView(40, null).known).toBe(false)
  })
})

describe('the weekly bank', () => {
  it('is the target of each logged day plus up to 200 of rollover, against what was eaten', () => {
    const week = [{ date: '2026-11-29', kcal: 390 }, { date: '2026-11-30', kcal: 640 }]
    const bank = weeklyBank({ dailyTarget: 2200, week, rolloverBonus: 145 })
    expect(bank.days).toBe(2)
    expect(bank.budget).toBe(2200 * 2 + 145)
    expect(bank.consumed).toBe(1030)
    expect(bank.remaining).toBe(3515)
    expect(bank.over).toBe(false)
    expect(bank.perDay).toBe(Math.round(3515 / 3))
    expect(weeklyBank({ dailyTarget: 2200, week, rolloverBonus: 900 }).budget).toBe(2200 * 2 + 200)
  })
  it('a day with nothing logged adds no room: nobody can spend days they never logged', () => {
    const empty = d => ({ date: '2026-11-2' + d, kcal: 0, protein: 0, logged: false })
    const week = [empty(4), empty(5), empty(6), empty(7), empty(8), { date: '2026-11-29', kcal: 2000, logged: true }, { date: '2026-11-30', kcal: 523, logged: true }]
    const bank = weeklyBank({ dailyTarget: 2200, week })
    expect(bank).toMatchObject({ days: 2, budget: 4400, consumed: 2523, remaining: 1877, over: false })
  })
  it('a member\'s first logged day has no bank yet', () => {
    const empty = d => ({ date: '2026-11-2' + d, kcal: 0, protein: 0, logged: false })
    const unlogged = [empty(4), empty(5), empty(6), empty(7), empty(8), empty(9)]
    expect(weeklyBank({ dailyTarget: 2200, week: [...unlogged, { date: '2026-11-30', kcal: 0, logged: false }] })).toBeNull()
    expect(weeklyBank({ dailyTarget: 2200, week: [...unlogged, { date: '2026-11-30', kcal: 523, logged: true }] })).toBeNull()
  })
  it('going over is calm: how much, and how much lighter over three days', () => {
    const week = Array.from({ length: 7 }, (_, i) => ({ date: '2026-11-2' + (3 + i), kcal: 2500 }))
    const bank = weeklyBank({ dailyTarget: 2200, week })
    expect(bank).toMatchObject({ over: true, remaining: -2100, perDay: 700, pct: 1 })
  })
  it('counts only the last seven days and needs a target', () => {
    const week = Array.from({ length: 10 }, () => ({ kcal: 1000 }))
    expect(weeklyBank({ dailyTarget: 2000, week }).consumed).toBe(7000)
    expect(weeklyBank({ dailyTarget: null, week })).toBeNull()
    expect(weeklyBank({ dailyTarget: 900, week: [{ kcal: 500 }, { kcal: 700 }] }).budget).toBe(1200 * 2)
    expect(weeklyBank({ dailyTarget: 900, week: [] })).toBeNull()
  })
})

describe('dates, water and fasting', () => {
  it('moves a date by whole days across months and years', () => {
    expect(shiftDate('2026-12-01', -1)).toBe('2026-11-30')
    expect(shiftDate('2026-12-31', 1)).toBe('2027-01-01')
    expect(shiftDate('2028-03-01', -1)).toBe('2028-02-29')
  })
  it('builds the seven days ending today with what was logged', () => {
    const strip = weekStrip('2026-11-30', [{ date: '2026-11-29', kcal: 1900, logged: true }, { date: '2026-11-28', kcal: 0, logged: false }])
    expect(strip.map(d => d.dayNum)).toEqual([24, 25, 26, 27, 28, 29, 30])
    expect(strip.at(-1)).toMatchObject({ today: true, weekday: 1 })
    expect(strip.map(d => d.logged)).toEqual([false, false, false, false, false, true, false])
  })
  it('adds water a glass at a time, per day, within reason', () => {
    expect(WATER_STEP_ML).toBe(250)
    let map = addWater(undefined, '2026-11-30')
    map = addWater(map, '2026-11-30')
    expect(waterOn(map, '2026-11-30')).toBe(500)
    expect(waterOn(map, '2026-11-29')).toBe(0)
    expect(waterOn(addWater(map, '2026-11-30', -9000), '2026-11-30')).toBe(0)
    expect(waterOn(addWater(map, '2026-11-30', 99999), '2026-11-30')).toBe(10000)
    expect(litres(1250)).toBe(1.3)
    let long = {}
    for (let i = 1; i <= 40; i++) long = addWater(long, shiftDate('2026-10-01', i))
    expect(Object.keys(long)).toHaveLength(30)
  })
  it('knows the four fasting windows and where a fast stands', () => {
    expect(FAST_PLANS.map(p => p.id)).toEqual(['12:12', '14:10', '16:8', '18:6'])
    const start = Date.UTC(2026, 10, 30, 20)
    expect(fastingState(null, start)).toMatchObject({ running: false, plan: '16:8', hours: 16, eatHours: 8 })
    const mid = fastingState({ plan: '16:8', startedAt: start }, start + 8 * 3600000)
    expect(mid).toMatchObject({ running: true, done: false, pct: 0.5, leftMs: 8 * 3600000 })
    expect(fastingState({ plan: '14:10', startedAt: start }, start + 15 * 3600000)).toMatchObject({ done: true, pct: 1, leftMs: 0 })
    expect(fastingState({ plan: 'nonsense', startedAt: start + 5 }, start).running).toBe(false)
    expect(hoursMinutes(13 * 3600000 + 5 * 60000)).toEqual({ h: 13, m: 5 })
  })
})

describe('a meal in words', () => {
  it('knows the staples, at their usual portion or the count said', () => {
    expect(STAPLE_COUNT).toBeGreaterThanOrEqual(40)
    const d = parseMealText('two eggs on toast with labneh')
    expect(d.known).toBe(true)
    expect(d.rows.map(r => r.name)).toEqual(['Eggs', 'Sourdough toast', 'Labneh'])
    expect(d.rows[0].qty).toBe(2)
    expect(parseMealText('3 eggs').rows[0].qty).toBe(3)
    expect(rowTotals(parseMealText('3 eggs').rows[0]).kcal).toBe(216)
    expect(d.source).toBe('voice')
  })
  it('reads Gulf dishes and does not count one food twice', () => {
    const names = t => parseMealText(t).rows.map(r => r.name)
    expect(names('chicken shawarma with hummus and fattoush')).toEqual(['Chicken shawarma', 'Hummus', 'Salad and vegetables'])
    expect(names('shish tawook and rice')).toEqual(['Shish tawook', 'Cooked rice or grains'])
    expect(names('lamb machboos')).toEqual(['Spiced rice with meat'])
    expect(names('grilled lamb chops')).toEqual(['Slow-cooked lamb'])
    expect(names('grilled hammour, karak and three dates')).toEqual(['Grilled white fish', 'Medjool dates', 'Karak tea'])
    expect(parseMealText('grilled hammour, karak and three dates').rows[1].qty).toBe(3)
    expect(names('kunafa')).toEqual(['Arabic sweet'])
  })
  it('counts alcohol as alcohol', () => {
    expect(mealTotals(parseMealText('glass of dry wine').rows).ethanol_g).toBeGreaterThan(10)
  })
  it('invents nothing for words it does not know', () => {
    const d = parseMealText('grandma special')
    expect(d.known).toBe(false)
    expect(d.rows).toHaveLength(1)
    expect(d.rows[0].name).toBe('grandma special')
    expect(mealTotals(d.rows).kcal).toBe(0)
    expect(parseMealText('').rows[0].name).toBe('Meal')
  })
})

describe('recipes for what is in the fridge', () => {
  it('are high in protein, add up, and have a picture that ships with the app', () => {
    expect(RECIPES.length).toBeGreaterThanOrEqual(5)
    for (const r of RECIPES) {
      const t = recipeTotals(r)
      expect(t.protein_g, r.id).toBeGreaterThanOrEqual(35)
      expect(t.kcal).toBeCloseTo(r1(r.rows.reduce((a, x) => a + x.kcal, 0)), 5)
      expect(existsSync(resolve(process.cwd(), 'public', r.image)), r.image).toBe(true)
      expect(r.steps.length).toBeGreaterThanOrEqual(2)
    }
    expect(recipeTotals(RECIPES[0])).toMatchObject({ kcal: 404, protein_g: 63.9 })
  })
  it('puts the best fit first and offers them all when nothing fits', () => {
    expect(recipesFor(['Salmon fillet', 'Edamame', 'Lemon'])[0].recipe.id).toBe('salmon-plate')
    expect(recipesFor(['Eggs', 'Avocado', 'Milk'])[0]).toMatchObject({ uses: 2 })
    expect(recipesFor(['Eggs', 'Avocado', 'Milk'])[0].recipe.id).toBe('egg-wrap')
    expect(recipesFor(['Ketchup'])).toHaveLength(RECIPES.length)
    expect(recipesFor([])).toHaveLength(RECIPES.length)
  })
  it('opens as a draft that stores as a recipe', () => {
    const d = draftFromRecipe(RECIPES[0])
    expect(d.source).toBe('recipe')
    expect(mealPayload(d).kcal).toBe(404)
  })
})

describe('where a meal came from', () => {
  it('names the pill for every source, and a manual one for any other', () => {
    expect(['photo_ai', 'barcode', 'label', 'voice', 'recipe', 'staple', 'search', 'manual', undefined].map(provenanceOf))
      .toEqual(['photo', 'barcode', 'label', 'voice', 'recipe', 'staple', 'staple', 'manual', 'manual'])
  })
})

describe('plain words only', () => {
  it('no row, chip or recipe carries an em dash', () => {
    const words = [...FAT_CHIPS.map(c => c.row.name), ...RECIPES.flatMap(r => [r.title, ...r.steps, ...r.rows.map(x => x.name)]), ...parseMealText('eggs shawarma hummus karak kunafa wine').rows.map(r => r.name)]
    for (const w of words) expect(w).not.toMatch(/[—–]/)
  })
})
