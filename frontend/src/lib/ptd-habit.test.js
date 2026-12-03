import { describe, expect, it } from 'vitest'
import { BADGES, FOOD_DAYS_LIMIT, GRID_DAYS, SHIELD_MAX, SHIELD_START, automaticity, badgesFor, daysBetween, foodDaysToRemember, forgetFoodDay, gridActiveDays, habitDays, habitWalk, heatGrid, newBadges, reconcileFoodDays } from './ptd-habit.js'

const run = (from, n) => daysBetween(from, new Date(Date.parse(from + 'T12:00:00Z') + (n - 1) * 86400000).toISOString().slice(0, 10))

describe('habitWalk: the day streak and its shields', () => {
  it('starts a new member on 0 days with the 2 shields already there', () => {
    expect(habitWalk({ activeDays: [], today: '2026-11-30' })).toMatchObject({ streak: 0, best: 0, shields: SHIELD_START, todayDone: false, startedOn: null })
    expect(SHIELD_START).toBe(2)
  })

  it('counts consecutive active days, today included once logged', () => {
    const w = habitWalk({ activeDays: run('2026-11-26', 5), today: '2026-11-30' })
    expect(w).toMatchObject({ streak: 5, best: 5, todayDone: true, startedOn: '2026-11-26', activeCount: 5 })
  })

  it('leaves today open: nothing logged yet neither counts nor breaks', () => {
    const w = habitWalk({ activeDays: run('2026-11-26', 4), today: '2026-11-30' })
    expect(w).toMatchObject({ streak: 4, todayDone: false, shields: 2 })
  })

  it('a missed day uses a shield and the streak carries on', () => {
    const w = habitWalk({ activeDays: ['2026-11-26', '2026-11-27', '2026-11-29'], today: '2026-11-29' })
    expect(w).toMatchObject({ streak: 3, shields: 1, shieldDays: ['2026-11-28'] })
  })

  it('two missed days use both shields; a third with none left starts over', () => {
    const two = habitWalk({ activeDays: ['2026-11-24', '2026-11-27'], today: '2026-11-27' })
    expect(two).toMatchObject({ streak: 2, shields: 0, shieldDays: ['2026-11-25', '2026-11-26'] })
    const three = habitWalk({ activeDays: ['2026-11-23', '2026-11-27'], today: '2026-11-27' })
    expect(three).toMatchObject({ streak: 1, best: 1, shields: 0, shieldDays: [] })
  })

  it('earns a shield on every 7th active day, never more than 2 kept', () => {
    // one gap uses a shield (1 left), then the 7th active day earns it back
    const days = [...run('2026-11-01', 3), ...run('2026-11-05', 4)]
    const w = habitWalk({ activeDays: days, today: '2026-11-08' })
    expect(w).toMatchObject({ streak: 7, shields: 2, activeCount: 7, toNextShield: 0 })
    expect(habitWalk({ activeDays: run('2026-10-01', 30), today: '2026-10-30' }).shields).toBe(SHIELD_MAX)
  })

  it('says how many active days are left to the next shield', () => {
    const w = habitWalk({ activeDays: ['2026-11-01', '2026-11-03', '2026-11-04'], today: '2026-11-04' })
    expect(w).toMatchObject({ shields: 1, toNextShield: 4 })
  })

  it('the flex day off neither uses a shield nor breaks the streak', () => {
    // 2026-11-27 is a Friday (weekday 5)
    const w = habitWalk({ activeDays: ['2026-11-25', '2026-11-26', '2026-11-28'], flexWeekday: 5, today: '2026-11-28' })
    expect(w).toMatchObject({ streak: 3, shields: 2, flexDays: ['2026-11-27'], shieldDays: [] })
  })

  it('a meal logged for yesterday after the fact repairs yesterday', () => {
    const before = habitWalk({ activeDays: ['2026-11-27', '2026-11-29'], today: '2026-11-29' })
    const after = habitWalk({ activeDays: ['2026-11-27', '2026-11-28', '2026-11-29'], today: '2026-11-29' })
    expect(before).toMatchObject({ streak: 2, shields: 1 })
    expect(after).toMatchObject({ streak: 3, shields: 2 })
  })

  it('keeps the best run after a break, and ignores days that are not dates or lie ahead', () => {
    const w = habitWalk({ activeDays: [...run('2026-11-01', 6), '2026-11-20', 'junk', null, '2027-01-01'], today: '2026-11-20' })
    expect(w).toMatchObject({ streak: 1, best: 6 })
  })
})

describe('habitWalk: a restored day (lib/ptd-restore.js)', () => {
  // 20, 21 active; 22 a shield; 23 active; 24 the last shield; 25 active; 26 missed with none left
  const broke = ['2026-11-20', '2026-11-21', '2026-11-23', '2026-11-25']

  it('a restored day keeps the streak going, uses no shield and adds nothing itself', () => {
    const w = habitWalk({ activeDays: [...broke, '2026-11-27'], restoredDays: ['2026-11-26'], today: '2026-11-27' })
    expect(w).toMatchObject({ streak: 5, best: 5, shields: 0, activeCount: 5, restoredDays: ['2026-11-26'], shieldDays: ['2026-11-22', '2026-11-24'] })
  })

  it('without the restore the same days start over', () => {
    const w = habitWalk({ activeDays: [...broke, '2026-11-27'], today: '2026-11-27' })
    expect(w).toMatchObject({ streak: 1, best: 4, shields: 0, restoredDays: [] })
  })

  it('no restores saved gives exactly the walk of before, field for field', () => {
    const cases = [
      { activeDays: [], today: '2026-11-30' },
      { activeDays: ['2026-11-23', '2026-11-27'], today: '2026-11-27' },
      { activeDays: ['2026-11-25', '2026-11-26', '2026-11-28'], flexWeekday: 5, today: '2026-11-28' },
      { activeDays: [...run('2026-11-01', 6), '2026-11-20'], today: '2026-11-20' },
    ]
    for (const c of cases) expect(habitWalk({ ...c, restoredDays: [] })).toEqual(habitWalk(c))
  })

  it('ignores restored entries that are not dates', () => {
    const w = habitWalk({ activeDays: [...broke, '2026-11-27'], restoredDays: ['junk', null, 7], today: '2026-11-27' })
    expect(w.streak).toBe(1)
  })
})

describe('heatGrid: 12 weeks of what was really logged', () => {
  const today = '2026-11-30'
  it('is 84 days, oldest first, ending today', () => {
    const g = heatGrid({ today })
    expect(g).toHaveLength(GRID_DAYS)
    expect(g.at(-1).date).toBe(today)
    expect(g[0].date).toBe('2026-09-08')
  })

  it('draws nothing for a day it knows nothing about', () => {
    expect(heatGrid({ today }).every(c => c.level === 0)).toBe(true)
  })

  it('levels: partial, logged, peak, shielded', () => {
    const g = Object.fromEntries(heatGrid({
      today,
      shieldDays: ['2026-11-25'],
      days: {
        '2026-11-26': { meal: true, kcal: 600, targetKcal: 2200 },
        '2026-11-27': { meal: true, kcal: 1900, targetKcal: 2200 },
        '2026-11-28': { workout: true },
        '2026-11-29': { meal: true, workout: true },
        '2026-11-30': { meal: true, kcal: 800, targetKcal: 2200, protein: 170, targetProtein: 165 },
      },
    }).map(c => [c.date, c.level]))
    expect(g['2026-11-25']).toBe(4)
    expect(g['2026-11-26']).toBe(1)
    expect(g['2026-11-27']).toBe(2)
    expect(g['2026-11-28']).toBe(2)
    expect(g['2026-11-29']).toBe(3)
    expect(g['2026-11-30']).toBe(3)
  })

  it('counts logged and peak days as active; a partial or a shielded day is not', () => {
    const g = heatGrid({ today, shieldDays: ['2026-11-25'], days: { '2026-11-26': { meal: true, kcal: 100, targetKcal: 2200 }, '2026-11-27': { workout: true }, '2026-11-28': { meal: true, workout: true } } })
    expect(gridActiveDays(g)).toBe(2)
  })
})

describe('automaticity: the 66-day habit figure', () => {
  it('is the share of 66 active days, capped at 98', () => {
    expect(automaticity(0)).toBe(0)
    expect(automaticity(33)).toBe(50)
    expect(automaticity(66)).toBe(98)
    expect(automaticity(84)).toBe(98)
    expect(automaticity(14)).toBe(21)
    expect(automaticity(-3)).toBe(0)
    expect(automaticity(undefined)).toBe(0)
  })
})

describe('the twelve badges', () => {
  it('are twelve: five for a first week, seven for a habit', () => {
    expect(BADGES).toHaveLength(12)
    expect(BADGES.filter(b => b.stage === 1)).toHaveLength(5)
    expect(new Set(BADGES.map(b => b.id)).size).toBe(12)
  })

  it('stay locked on figures the app does not have, never guessed open', () => {
    expect(badgesFor({}).some(b => b.unlocked)).toBe(false)
    expect(badgesFor().some(b => b.unlocked)).toBe(false)
  })

  it('unlock from real figures', () => {
    const open = id => badgesFor({ best: 10, mealsLogged: 2, bestWaterMl: 1250, adaptedWorkouts: 1, streakWeeks: 4, fitnessAge: 31, age: 40 }).find(b => b.id === id).unlocked
    for (const id of ['first-spark', 'locked-in', 'speed-logger', 'hydration', 'hotel-warrior', 'iron-consistency', 'younger-engine']) expect(open(id), id).toBe(true)
    for (const id of ['monthly-standard', 'century-club', 'clean-precision', 'private-baseline', 'fasting-discipline']) expect(open(id), id).toBe(false)
  })

  it('carry no claim about how the member ranks against others', () => {
    for (const b of BADGES) expect(b.title + b.sub).not.toMatch(/top\s*\d+\s*%|%/i)
  })

  it('names only the badges not celebrated yet', () => {
    expect(newBadges({ best: 3 }, []).map(b => b.id)).toEqual(['first-spark'])
    expect(newBadges({ best: 3 }, ['first-spark'])).toEqual([])
    expect(newBadges({ best: 3 }, 'junk').map(b => b.id)).toEqual(['first-spark'])
  })
})

describe('habitDays: what is known of each day', () => {
  const S = { workouts: [{ d: '2026-11-28' }, { d: 'junk' }, null], ptdFoodDays: ['2026-10-01', 7] }
  const fuel = {
    '2026-11-28': { kcal: 1900, protein: 170, target: { kcal: 2200, protein: 165 }, logged: true },
    '2026-11-29': { kcal: null, protein: null, logged: true },
    '2026-11-30': { kcal: 300, protein: 20, logged: false },
  }
  it('joins workouts, remembered meal days and the days the service answered with', () => {
    const { days, activeDays } = habitDays(S, fuel)
    expect(activeDays.sort()).toEqual(['2026-10-01', '2026-11-28'])
    expect(days['2026-11-28']).toMatchObject({ workout: true, meal: true, kcal: 1900, targetProtein: 165 })
    expect(days['2026-10-01']).toEqual({ meal: true })
  })
  it('does not count a day the service has no figures for, or marked as not logged', () => {
    const { days } = habitDays({}, fuel)
    expect(days['2026-11-29']).toBeUndefined()
    expect(days['2026-11-30']).toBeUndefined()
  })
  it('remembers new meal days once and retains enough history for a 365-day meal streak (400 cap)', () => {
    const r = foodDaysToRemember(S, fuel)
    expect(r.fresh).toEqual(['2026-11-28'])
    expect(r.next).toEqual(['2026-10-01', '2026-11-28'])
    expect(foodDaysToRemember({ ptdFoodDays: ['2026-11-28'] }, fuel).fresh).toEqual([])
    expect(FOOD_DAYS_LIMIT).toBeGreaterThanOrEqual(365)
    const many = run('2025-11-01', FOOD_DAYS_LIMIT + 5)
    const kept = foodDaysToRemember({ ptdFoodDays: many.slice(0, -1) }, { [many.at(-1)]: { kcal: 1800, logged: true } }).next
    expect(kept).toHaveLength(FOOD_DAYS_LIMIT)
    expect(kept[0]).toBe(many[5])
    expect(kept.at(-1)).toBe(many.at(-1))
    const walk = habitWalk({ activeDays: kept, today: kept.at(-1) })
    expect(walk.streak).toBe(FOOD_DAYS_LIMIT)
    expect(walk.streak).toBeGreaterThanOrEqual(365)
  })
  it('forgets a deleted food day cleanly without touching other days', () => {
    expect(forgetFoodDay({ ptdFoodDays: ['2026-11-28', '2026-11-29'] }, '2026-11-29')).toEqual({ changed: true, next: ['2026-11-28'] })
    expect(forgetFoodDay({ ptdFoodDays: ['2026-11-28'] }, '2026-11-29')).toEqual({ changed: false, next: ['2026-11-28'] })
    expect(forgetFoodDay(null, 'bad-date')).toEqual({ changed: false, next: [] })
  })
  it('reconciles logged:false days out of habitDays and ptdFoodDays, and rejects calendar-invalid or out-of-range dates', () => {
    const rec = reconcileFoodDays({ ptdFoodDays: ['2026-11-28', '2026-11-29', '0000-00-00', '2026-13-01'] }, {
      '2026-11-29': { logged: false },
      '2026-11-30': { logged: true, kcal: 1400 },
    })
    expect(rec.changed).toBe(true)
    expect(rec.removed).toEqual(['2026-11-29'])
    expect(rec.fresh).toEqual(['2026-11-30'])
    expect(rec.next).toEqual(['2026-11-28', '2026-11-30'])
    expect(habitDays({ ptdFoodDays: ['2026-11-29', '0001-01-01'] }, { '2026-11-29': { logged: false } }).activeDays).toEqual([])
    expect(daysBetween('0000-00-00', '2026-11-30')).toEqual([])
    // Evicted older day at FOOD_DAYS_LIMIT must not report fresh (prevents TodayRoom PUT churn)
    const full = run('2025-11-01', FOOD_DAYS_LIMIT)
    expect(foodDaysToRemember({ ptdFoodDays: full }, { '2025-10-01': { logged: true, kcal: 1200 } }).fresh).toEqual([])
  })
  it('survives a profile with nothing in it', () => {
    expect(habitDays(undefined)).toEqual({ days: {}, activeDays: [] })
    expect(foodDaysToRemember(null, null)).toEqual({ fresh: [], next: [] })
  })
})
