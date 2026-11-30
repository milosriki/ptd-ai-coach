import { describe, expect, it } from 'vitest'
import {
  BLUEPRINT_STEP, BODY_LIMITS, BURN_BACK, CHECKPOINTS, DEFAULT_TIER, EQUIP_PRESETS, FOCUS_ZONES, HIDDEN_FAT_CHIPS,
  HOLD_MS, HOTEL_MINUTES, KCAL_FLOOR, OBSTACLES, SAMPLE_MEAL, SAMPLE_SESSION, TIER_MINUTES,
  activityFactor, adjustBlueprint, burnBackOptions, checkpointsDone, clampBody, cleanBody, cleanBurnBack, cleanTargets,
  computeBlueprint, equipmentFor, firstName, holdState, hotelSwap, isTier, kcalFloor, macroKcal, mealTotals, nearestTier,
  V2_KEYS, applyV2, onboardingV2, presetOf, pulseMs, readV2, restingEnergy, sessionBurn, stepIndex, toKg, toggleIn, trialPlan,
  LIKED_FOODS, cleanMealTimes, foodContext, likedChoices,
} from './onboarding-v2.js'

describe('session tiers', () => {
  it('are 20, 30, 45 and 60 minutes', () => {
    expect(TIER_MINUTES).toEqual([20, 30, 45, 60])
    expect(TIER_MINUTES).toContain(DEFAULT_TIER)
  })

  it('reads a session length as the nearest tier, the shorter one on a tie', () => {
    expect(nearestTier(20)).toBe(20)
    expect(nearestTier(25)).toBe(20)
    expect(nearestTier(38)).toBe(45)
    expect(nearestTier(90)).toBe(60)
    expect(nearestTier(5)).toBe(20)
  })

  it('falls back to the default for a length that is not one', () => {
    for (const v of [null, undefined, 'x', 0, -10, NaN]) expect(nearestTier(v)).toBe(DEFAULT_TIER)
  })

  it('knows a wheel-picked length from a tier', () => {
    expect(isTier(45)).toBe(true)
    expect(isTier(90)).toBe(false)
  })
})

describe('equipment presets', () => {
  it('a full gym is no selection, which the intake reads as the whole library', () => {
    expect(equipmentFor('gym')).toEqual([])
    expect(equipmentFor('dumbbells')).toEqual(['dumbbell', 'body weight'])
    expect(equipmentFor('bodyweight')).toEqual(['body weight'])
    expect(equipmentFor('nonsense')).toEqual([])
  })

  it('keeps a preset to what the picker offers, and hands out a copy', () => {
    expect(equipmentFor('dumbbells', ['dumbbell', 'barbell'])).toEqual(['dumbbell'])
    const list = equipmentFor('bodyweight')
    list.push('x')
    expect(EQUIP_PRESETS.bodyweight).toEqual(['body weight'])
  })

  it('names the preset a list is, in any order, and none for a hand-picked list', () => {
    expect(presetOf([])).toBe('gym')
    expect(presetOf(undefined)).toBe('gym')
    expect(presetOf(['body weight', 'dumbbell'])).toBe('dumbbells')
    expect(presetOf(['body weight'])).toBe('bodyweight')
    expect(presetOf(['kettlebell'])).toBe(null)
  })
})

describe('toggleIn', () => {
  it('switches one on and off, in the order of the full list', () => {
    expect(toggleIn([], 'core', FOCUS_ZONES)).toEqual(['core'])
    expect(toggleIn(['core'], 'chest', FOCUS_ZONES)).toEqual(['chest', 'core'])
    expect(toggleIn(['chest', 'core'], 'chest', FOCUS_ZONES)).toEqual(['core'])
  })

  it('drops what the list does not know and survives a missing list', () => {
    expect(toggleIn(['old', 'travel'], 'schedule', OBSTACLES)).toEqual(['schedule', 'travel'])
    expect(toggleIn(undefined, 'nope', OBSTACLES)).toEqual([])
  })
})

describe('the body', () => {
  it('keeps every figure inside its range and on its step', () => {
    expect(clampBody('age', 12)).toBe(BODY_LIMITS.age[0])
    expect(clampBody('age', 140)).toBe(BODY_LIMITS.age[1])
    expect(clampBody('heightCm', 171.6)).toBe(172)
    expect(clampBody('weightKg', 80.26)).toBe(80.5)
    expect(clampBody('weightKg', 'abc')).toBe(75)
  })

  it('reads back whatever was saved as a usable body', () => {
    expect(cleanBody()).toEqual({ sex: null, age: 35, heightCm: 170, weightKg: 75 })
    expect(cleanBody({ sex: 'female', age: 41, heightCm: 165, weightKg: 62 })).toEqual({ sex: 'female', age: 41, heightCm: 165, weightKg: 62 })
    expect(cleanBody({ sex: 'robot', age: '9', heightCm: null, weightKg: 999 })).toEqual({ sex: null, age: 16, heightCm: 170, weightKg: 250 })
  })

  it('reads a logged weight in kg whatever the profile is in', () => {
    expect(toKg(80, 'kg')).toBe(80)
    expect(toKg(176, 'lb')).toBeCloseTo(79.83, 2)
  })
})

describe('the blueprint', () => {
  const man = { sex: 'male', age: 40, heightCm: 180, weightKg: 85 }

  it('rests on the Mifflin-St Jeor estimate, the mean of the two when no sex is given', () => {
    expect(restingEnergy(man)).toBe(10 * 85 + 6.25 * 180 - 5 * 40 + 5)
    expect(restingEnergy({ ...man, sex: 'female' })).toBe(restingEnergy(man) - 166)
    expect(restingEnergy({ ...man, sex: null })).toBe(restingEnergy(man) - 83)
  })

  it('counts more training days as more energy, within sensible bounds', () => {
    const f = [0, 1, 2, 3, 4, 5, 6, 7].map(activityFactor)
    expect(f).toEqual([...f].sort((a, b) => a - b))
    expect(f[0]).toBeGreaterThanOrEqual(1.2)
    expect(f[7]).toBeLessThanOrEqual(1.9)
    expect(activityFactor(99)).toBe(activityFactor(7))
    expect(activityFactor('x')).toBe(activityFactor(0))
  })

  it('calories are exactly the grams at 4 / 4 / 9, for every body and goal', () => {
    for (const sex of ['male', 'female', null]) for (const goal of ['fatloss', 'muscle', 'strength', 'general', 'endurance', 'unknown'])
      for (const weightKg of [45, 62, 85, 130, 220]) for (const daysPerWeek of [1, 3, 6]) {
        const bp = computeBlueprint({ sex, age: 38, heightCm: 172, weightKg, goal, daysPerWeek })
        expect(bp.kcal, `${sex} ${goal} ${weightKg}`).toBe(4 * bp.protein_g + 4 * bp.carbs_g + 9 * bp.fat_g)
        for (const k of ['protein_g', 'carbs_g', 'fat_g']) {
          expect(Number.isInteger(bp[k])).toBe(true)
          expect(bp[k]).toBeGreaterThanOrEqual(0)
        }
      }
  })

  it('gives 2.0 g of protein per kg, capped at 40% of the day', () => {
    expect(computeBlueprint({ ...man, goal: 'general', daysPerWeek: 3 }).protein_g).toBe(170)
    const heavy = computeBlueprint({ sex: 'female', age: 60, heightCm: 150, weightKg: 200, goal: 'fatloss', daysPerWeek: 1 })
    expect(heavy.protein_g).toBeLessThan(400)
    expect(4 * heavy.protein_g).toBeLessThanOrEqual(heavy.kcal * 0.41)
  })

  it('a cut eats less than maintenance and a muscle goal more', () => {
    const at = goal => computeBlueprint({ ...man, goal, daysPerWeek: 4 }).kcal
    expect(at('fatloss')).toBeLessThan(at('general'))
    expect(at('muscle')).toBeGreaterThan(at('general'))
  })

  it('never aims under the floor, however small the body', () => {
    const small = computeBlueprint({ sex: 'female', age: 80, heightCm: 135, weightKg: 36, goal: 'fatloss', daysPerWeek: 0 })
    expect(small.floor).toBe(KCAL_FLOOR.female)
    expect(small.kcal).toBeGreaterThanOrEqual(KCAL_FLOOR.female - 4)   // within one gram of rounding
    expect(kcalFloor(null)).toBe((KCAL_FLOOR.female + KCAL_FLOOR.male) / 2)
  })

  it('is the same answer every time', () => {
    expect(computeBlueprint({ ...man, goal: 'muscle', daysPerWeek: 4 })).toEqual(computeBlueprint({ ...man, goal: 'muscle', daysPerWeek: 4 }))
  })
})

describe('editing the blueprint', () => {
  const bp = computeBlueprint({ sex: 'male', age: 40, heightCm: 180, weightKg: 85, goal: 'general', daysPerWeek: 3 })

  it('a macro moves by its step and the calories follow', () => {
    const up = adjustBlueprint(bp, 'protein_g', 1)
    expect(up.protein_g).toBe(bp.protein_g + BLUEPRINT_STEP.protein_g)
    expect(up.kcal).toBe(bp.kcal + 4 * BLUEPRINT_STEP.protein_g)
    const fat = adjustBlueprint(bp, 'fat_g', -1)
    expect(fat.kcal).toBe(bp.kcal - 9)
    expect(fat.kcal).toBe(macroKcal(fat))
  })

  it('the calorie figure moves in forties, through carbs', () => {
    const up = adjustBlueprint(bp, 'kcal', 1)
    expect(up.kcal).toBe(bp.kcal + 40)
    expect(up.carbs_g).toBe(bp.carbs_g + 10)
    expect(up.protein_g).toBe(bp.protein_g)
    expect(adjustBlueprint(up, 'kcal', -1)).toEqual(bp)
  })

  it('stays exact through any run of taps', () => {
    let cur = bp
    const taps = [['kcal', 1], ['fat_g', 1], ['carbs_g', -1], ['protein_g', 1], ['kcal', -1], ['fat_g', -1], ['carbs_g', 1]]
    for (let i = 0; i < 40; i++) {
      const [field, dir] = taps[i % taps.length]
      cur = adjustBlueprint(cur, field, dir)
      expect(cur.kcal).toBe(macroKcal(cur))
    }
  })

  it('will not empty a macro or go under the floor', () => {
    const lean = { kcal: 9, protein_g: 0, carbs_g: 0, fat_g: 1, floor: 0 }
    expect(adjustBlueprint(lean, 'carbs_g', -1)).toBe(lean)
    expect(adjustBlueprint(lean, 'protein_g', -1)).toBe(lean)
    const atFloor = { kcal: 1520, protein_g: 100, carbs_g: 190, fat_g: 40, floor: 1500 }
    expect(adjustBlueprint(atFloor, 'kcal', -1)).toBe(atFloor)
    expect(adjustBlueprint(atFloor, 'kcal', 1).kcal).toBe(1560)
    expect(adjustBlueprint(bp, 'sodium', 1)).toBe(bp)
  })

  it('reads a saved blueprint back as whole grams whose sum is the calories', () => {
    expect(cleanTargets({ kcal: 9999, protein_g: 150.4, carbs_g: 200, fat_g: 60 })).toEqual({ kcal: 4 * 150 + 4 * 200 + 9 * 60, protein_g: 150, carbs_g: 200, fat_g: 60 })
    expect(cleanTargets(null)).toBe(null)
    expect(cleanTargets({ protein_g: 'x', carbs_g: 1, fat_g: 1 })).toBe(null)
    expect(cleanTargets({ protein_g: -5, carbs_g: 1, fat_g: 1 })).toBe(null)
  })
})

describe('adding back training burn', () => {
  it('offers off, half and full, in that order', () => {
    const opts = burnBackOptions({ kcal: 2200, weightKg: 80, sessionMin: 45 })
    expect(opts.map(o => o.id)).toEqual(BURN_BACK)
    expect(opts[0]).toEqual({ id: false, add: 0, kcal: 2200 })
    expect(opts[2].add).toBe(sessionBurn({ weightKg: 80, sessionMin: 45 }))
    expect(opts[1].add).toBeGreaterThan(0)
    expect(opts[1].add).toBeLessThan(opts[2].add)
    for (const o of opts) expect(o.kcal).toBe(2200 + o.add)
  })

  it('a longer session and a heavier body burn more, in tens', () => {
    expect(sessionBurn({ weightKg: 80, sessionMin: 60 })).toBeGreaterThan(sessionBurn({ weightKg: 80, sessionMin: 20 }))
    expect(sessionBurn({ weightKg: 100, sessionMin: 45 })).toBeGreaterThan(sessionBurn({ weightKg: 60, sessionMin: 45 }))
    expect(sessionBurn({ weightKg: 83, sessionMin: 45 }) % 10).toBe(0)
    expect(sessionBurn({ weightKg: 80, sessionMin: 0 })).toBe(0)
  })

  it('reads an older yes as full and anything unknown as off', () => {
    expect(cleanBurnBack(true)).toBe('full')
    expect(cleanBurnBack('half')).toBe('half')
    expect(cleanBurnBack('lots')).toBe(false)
    expect(cleanBurnBack(undefined)).toBe(false)
  })
})

describe('the sample meal', () => {
  it('is the exact sum of its rows, and every row is its own macros at 4 / 4 / 9', () => {
    for (const row of SAMPLE_MEAL) expect(row.kcal).toBe(macroKcal(row))
    const total = mealTotals(SAMPLE_MEAL)
    expect(total).toEqual({ kcal: 574, protein_g: 56, carbs_g: 47, fat_g: 18 })
    expect(total.kcal).toBe(macroKcal(total))
  })

  it('a hidden cooking fat chip adds its spoonful and nothing else', () => {
    expect(HIDDEN_FAT_CHIPS.map(c => [c.id, c.kcal, c.fat_g])).toEqual([['oil', 119, 13.5], ['butter', 102, 11.5], ['sauce', 90, 8]])
    expect(mealTotals(SAMPLE_MEAL, ['oil'])).toEqual({ kcal: 693, protein_g: 56, carbs_g: 47, fat_g: 31.5 })
    expect(mealTotals(SAMPLE_MEAL, ['butter'])).toEqual({ kcal: 676, protein_g: 56.1, carbs_g: 47, fat_g: 29.5 })
    expect(mealTotals(SAMPLE_MEAL, ['sauce'])).toEqual({ kcal: 664, protein_g: 56.6, carbs_g: 51, fat_g: 26 })
  })

  it('chips add up together, and taking one off is the meal as it was', () => {
    expect(mealTotals(SAMPLE_MEAL, ['oil', 'butter', 'sauce'])).toEqual({ kcal: 574 + 119 + 102 + 90, protein_g: 56.7, carbs_g: 51, fat_g: 51 })
    expect(mealTotals(SAMPLE_MEAL, [])).toEqual(mealTotals(SAMPLE_MEAL))
    expect(mealTotals(SAMPLE_MEAL, ['unknown'])).toEqual(mealTotals(SAMPLE_MEAL))
  })
})

describe('the hotel swap', () => {
  it('trades the barbell and the cable for dumbbells and fits twenty minutes', () => {
    const out = hotelSwap()
    expect(out.minutes).toBe(HOTEL_MINUTES)
    expect(out.session.map(e => e.id)).toEqual(['inclineDb', 'oneArmDb', 'squat'])
    expect(out.diff).toEqual([
      { kind: 'swap', from: 'bench', to: 'inclineDb' },
      { kind: 'swap', from: 'row', to: 'oneArmDb' },
      { kind: 'drop', from: 'press' },
    ])
    for (const e of out.session) expect(e.sets).toBeLessThanOrEqual(3)
  })

  it('leaves the session it was given untouched, so Undo is the original', () => {
    const before = JSON.stringify(SAMPLE_SESSION)
    hotelSwap()
    expect(JSON.stringify(SAMPLE_SESSION)).toBe(before)
  })
})

describe('the calibration loader', () => {
  it('ticks its four checkpoints a quarter at a time', () => {
    expect(CHECKPOINTS).toHaveLength(4)
    expect([0, 0.2, 0.25, 0.5, 0.74, 0.75, 1].map(checkpointsDone)).toEqual([0, 0, 1, 2, 2, 3, 4])
    expect(checkpointsDone(-1)).toBe(0)
    expect(checkpointsDone(7)).toBe(4)
    expect(checkpointsDone('x')).toBe(0)
  })
})

describe('the hold', () => {
  it('fills over one second, the buzz rising from 0.25 to 1.0', () => {
    expect(HOLD_MS).toBe(1000)
    expect(holdState(0)).toEqual({ progress: 0, intensity: 0.25, done: false })
    expect(holdState(500)).toEqual({ progress: 0.5, intensity: 0.625, done: false })
    expect(holdState(1000)).toEqual({ progress: 1, intensity: 1, done: true })
    expect(holdState(4000).progress).toBe(1)
    expect(holdState(-50).progress).toBe(0)
  })

  it('a stronger buzz is a longer one', () => {
    expect(pulseMs(0.25)).toBeLessThan(pulseMs(1))
    expect(pulseMs(1)).toBe(40)
    expect(pulseMs(9)).toBe(40)
  })
})

describe('the trial', () => {
  it('is only described when there really is one', () => {
    for (const v of [undefined, null, 0, -3, 'x', NaN, 0.4]) expect(trialPlan(v)).toBe(null)
  })

  it('reminds the day before it ends', () => {
    expect(trialPlan(7)).toEqual({ days: 7, reminderDay: 6 })
    expect(trialPlan('14')).toEqual({ days: 14, reminderDay: 13 })
    expect(trialPlan(1)).toEqual({ days: 1, reminderDay: 1 })
  })
})

describe('which onboarding a member gets', () => {
  it('is the twelve screens in the PTD builds and on the member site', () => {
    expect(onboardingV2({ ptdMode: true }, { ptdBuild: true })).toBe(true)
    expect(onboardingV2({}, { hostname: 'ptdcoach.ai' })).toBe(true)
  })

  it('stays the questionnaire everywhere else, a managed instance without the flag included', () => {
    expect(onboardingV2({ ptdMode: true })).toBe(false)
    expect(onboardingV2(null)).toBe(false)
    expect(onboardingV2({}, { hostname: 'gym.example.org' })).toBe(false)
  })

  it('the server can say either way, and that wins', () => {
    expect(onboardingV2({ ptd: { onboarding: 'v2' } })).toBe(true)
    expect(onboardingV2({ ptd: { onboarding: 'v1' } }, { ptdBuild: true, hostname: 'ptdcoach.ai' })).toBe(false)
    expect(onboardingV2({ ptd: { onboarding: 'v9' } })).toBe(false)
  })
})

describe('small things', () => {
  it('a first name is the first word', () => {
    expect(firstName('  Ana Maria  ')).toBe('Ana')
    expect(firstName('')).toBe('')
    expect(firstName(null)).toBe('')
    expect(firstName('x'.repeat(60))).toHaveLength(24)
  })

  it('finds a draft saved by an older version at the screen that replaced its own', () => {
    const steps = ['goal', 'tiers', 'extras', 'review']
    expect(stepIndex(steps, 'extras')).toBe(2)
    expect(stepIndex(steps, 'length')).toBe(1)
    expect(stepIndex(steps, 'equipment')).toBe(1)
    expect(stepIndex(steps, 'gone')).toBe(-1)
    expect(stepIndex(steps, undefined)).toBe(-1)
  })
})

describe('the settings the screens save', () => {
  it('go under ptd keys of their own, never into the intake profile', () => {
    const s = { coach: { profile: { goal: 'muscle' } } }
    applyV2(s, { coach: 'alex', name: 'Ana', tier: 30, burnBack: 'half', nonsense: 1 })
    expect(s).toEqual({ coach: { profile: { goal: 'muscle' } }, ptdCoach: 'alex', ptdName: 'Ana', ptdTier: 30, ptdBurnBack: 'half' })
    for (const key of Object.values(V2_KEYS)) expect(key).toMatch(/^ptd[A-Z]/)
  })

  it('start from the best guess on a profile that has none', () => {
    const v = readV2({}, { userName: 'Sam Lee', lastWeightKg: 82.4, sessionMin: 60, equipment: ['body weight'], coachIds: ['alex', 'maya'] })
    expect(v).toMatchObject({ coach: null, name: 'Sam', sex: null, age: 35, heightCm: 170, weightKg: 82.5, tier: 60, focus: [], equip: 'bodyweight', obstacles: [], rollover: false, burnBack: false, targets: null, commitAt: null })
  })

  it('read back what was saved, and make junk safe', () => {
    const saved = applyV2({}, { coach: 'maya', name: 'Ana', sex: 'female', age: 41, heightCm: 165, weightKg: 62, tier: 20, focus: ['core', 'chest'], equip: 'dumbbells', obstacles: ['travel'], rollover: true, burnBack: 'full', targets: { protein_g: 120, carbs_g: 180, fat_g: 55 }, commitAt: 5 })
    expect(readV2(saved, { coachIds: ['alex', 'maya'] })).toEqual({ diet: null, allergies: [], likes: [], reminderMode: null, mealTimes: {}, coach: 'maya', name: 'Ana', sex: 'female', age: 41, heightCm: 165, weightKg: 62, tier: 20, focus: ['chest', 'core'], equip: 'dumbbells', obstacles: ['travel'], rollover: true, burnBack: 'full', targets: { kcal: 480 + 720 + 495, protein_g: 120, carbs_g: 180, fat_g: 55 }, commitAt: 5 })
    const junk = readV2({ ptdCoach: 'zed', ptdTier: 33, ptdFocus: 'core', ptdEquip: 'rocket', ptdObstacles: [1, 'travel'], ptdRollover: 'yes', ptdBurnBack: true, ptdTargets: 'x', ptdCommitAt: 'now' }, { coachIds: ['alex'] })
    expect(junk).toMatchObject({ coach: null, tier: 45, focus: [], equip: 'gym', obstacles: ['travel'], rollover: false, burnBack: 'full', targets: null, commitAt: null })
  })

  it('the food answers: known choices only, liked foods that fit the diet and allergies, times as HH:MM', () => {
    const saved = applyV2({}, { diet: 'pescatarian', allergies: ['dairy', 'made-up'], likes: ['chicken', 'fish', 'cheese', 'rice', 'pizza'], reminderMode: 'meals', mealTimes: { breakfast: '07:30', lunch: '25:00', dinner: '19:45', snack: '16:00' } })
    expect(saved).toMatchObject({ ptdDiet: 'pescatarian', ptdLikedFoods: ['chicken', 'fish', 'cheese', 'rice', 'pizza'], ptdReminderMode: 'meals' })
    expect(readV2(saved)).toMatchObject({ diet: 'pescatarian', allergies: ['dairy'], likes: ['fish', 'rice'], reminderMode: 'meals', mealTimes: { breakfast: '07:30', dinner: '19:45' } })
    expect(readV2({ ptdDiet: 'carnivore', ptdAllergies: 'nuts', ptdLikedFoods: 'rice', ptdReminderMode: true, ptdMealTimes: ['07:30'] })).toMatchObject({ diet: null, allergies: [], likes: [], reminderMode: null, mealTimes: {} })
  })

  it('liked foods offered: everything without a diet, less for a diet or an allergy', () => {
    expect(likedChoices(null)).toEqual(LIKED_FOODS)
    expect(likedChoices('halal', [])).toEqual(LIKED_FOODS)
    expect(likedChoices('vegetarian')).not.toEqual(expect.arrayContaining(['chicken', 'beef', 'lamb', 'fish']))
    expect(likedChoices('vegetarian')).toEqual(expect.arrayContaining(['eggs', 'cheese', 'hummus']))
    expect(likedChoices('vegan', ['nuts'])).toEqual(['rice', 'bread', 'pasta', 'potatoes', 'oats', 'hummus', 'lentils', 'salad', 'fruit', 'dates'])
    expect(likedChoices('none', ['gluten', 'eggs'])).not.toEqual(expect.arrayContaining(['bread', 'pasta', 'eggs']))
    expect(cleanMealTimes({ daily: '20:00', lunch: '9:00' })).toEqual({ daily: '20:00' })
    expect(cleanMealTimes(null)).toEqual({})
  })

  it('what a meal reading is told about the member: their answers, or nothing', () => {
    expect(foodContext({})).toBe(null)
    expect(foodContext({ ptdDiet: 'none' })).toBe(null)
    expect(foodContext({ ptdDiet: 'vegan', ptdAllergies: ['nuts'], ptdLikedFoods: ['chicken', 'hummus', 'nuts', 'rice'] })).toEqual({ diet: 'vegan', allergies: ['nuts'], likes: ['rice', 'hummus'] })
    expect(foodContext({ ptdLikedFoods: ['dates'], ptdDiet: 'made-up' })).toEqual({ likes: ['dates'] })
  })

  it('a logged weight wins over the one typed at sign-up', () => {
    expect(readV2({ ptdWeightKg: 70 }, { lastWeightKg: 68 }).weightKg).toBe(68)
    expect(readV2({ ptdWeightKg: 70 }).weightKg).toBe(70)
  })
})
