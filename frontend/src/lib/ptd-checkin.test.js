import { describe, expect, it } from 'vitest'
import { CHECKIN_STEP, MIN_KCAL, checkInDone, checkInFor, checkInWeek } from './ptd-checkin.js'

const targets = { kcal: 2200, protein_g: 165, carbs_g: 220, fat_g: 73 }
const sum = r => 4 * r.protein_g + 4 * r.carbs_g + 9 * r.fat_g

describe('checkInFor', () => {
  it('proposes nothing without targets, and waits while there is too little data', () => {
    expect(checkInFor({})).toBeNull()
    expect(checkInFor({ targets: { kcal: 0 } })).toBeNull()
    expect(checkInFor({ targets, adaptive: { ready: false, recommendedKcal: 2000 } })).toEqual({ ready: false })
    expect(checkInFor({ targets })).toEqual({ ready: false })
  })

  it('holds when the estimate is within 50 kcal of the target', () => {
    expect(checkInFor({ targets, adaptive: { ready: true, recommendedKcal: 2230 } })).toMatchObject({ ready: true, kind: 'hold', delta: 0, kcal: 2200, protein_g: 165 })
  })

  it('moves at most 120 kcal a week towards the estimate', () => {
    const down = checkInFor({ targets, adaptive: { ready: true, recommendedKcal: 1800 } })
    expect(down.kind).toBe('down')
    expect(Math.abs(down.delta)).toBeLessThanOrEqual(CHECKIN_STEP + 4)
    const up = checkInFor({ targets, adaptive: { ready: true, recommendedKcal: 2600 } })
    expect(up.kind).toBe('up')
    expect(up.delta).toBeGreaterThan(100)
    expect(up.delta).toBeLessThanOrEqual(CHECKIN_STEP + 4)
  })

  it('a small gap moves by the gap, not by the full step', () => {
    const r = checkInFor({ targets, adaptive: { ready: true, recommendedKcal: 2270 } })
    expect(r.kind).toBe('up')
    expect(r.delta).toBeGreaterThanOrEqual(62)
    expect(r.delta).toBeLessThanOrEqual(78)
  })

  it('the new macros add up to the new target exactly', () => {
    for (const rec of [1500, 1800, 2000, 2270, 2400, 2600, 3000]) {
      const r = checkInFor({ targets, adaptive: { ready: true, recommendedKcal: rec } })
      expect(sum(r), String(rec)).toBe(r.kcal)
    }
  })

  it('never lowers protein, and scales fat with the target', () => {
    const down = checkInFor({ targets, adaptive: { ready: true, recommendedKcal: 1800 } })
    expect(down.protein_g).toBe(165)
    expect(down.fat_g).toBeLessThan(73)
    expect(down.carbs_g).toBeLessThan(220)
    const up = checkInFor({ targets, adaptive: { ready: true, recommendedKcal: 2600 } })
    expect(up.protein_g).toBeGreaterThanOrEqual(165)
    expect(up.fat_g).toBeGreaterThanOrEqual(73)
  })

  it('does not go under the floor', () => {
    const r = checkInFor({ targets: { kcal: 1450, protein_g: 130, carbs_g: 120, fat_g: 50 }, adaptive: { ready: true, recommendedKcal: 1400 } })
    expect(r.kcal).toBeGreaterThanOrEqual(MIN_KCAL - 4)
  })
})

describe('one check-in a week', () => {
  it('names the Monday of a date', () => {
    expect(checkInWeek('2026-11-30')).toBe('2026-11-30') // a Monday
    expect(checkInWeek('2026-12-06')).toBe('2026-11-30') // the Sunday after
    expect(checkInWeek('2026-12-07')).toBe('2026-12-07')
  })
  it('is done for the week it was applied in, and due again the next', () => {
    expect(checkInDone({ week: '2026-11-30', kcal: 2100 }, '2026-12-03')).toBe(true)
    expect(checkInDone({ week: '2026-11-30', kcal: 2100 }, '2026-12-07')).toBe(false)
    expect(checkInDone(null, '2026-12-07')).toBe(false)
  })
})
