import { describe, expect, it } from 'vitest'
import { DIAL_TICKS, dialTicks, restFraction } from './rest-dial.js'

describe('the rest dial', () => {
  it('reads the rest left as a fraction, clamped, and empty for junk', () => {
    expect(restFraction(30, 60)).toBe(0.5)
    expect(restFraction(60, 60)).toBe(1)
    expect(restFraction(90, 60)).toBe(1)
    expect(restFraction(-5, 60)).toBe(0)
    expect(restFraction(10, 0)).toBe(0)
    expect(restFraction('x', 60)).toBe(0)
  })

  it('draws a full ring of ticks, lit for the part that is left', () => {
    const full = dialTicks(1)
    expect(full).toHaveLength(DIAL_TICKS)
    expect(full.every(k => k.on)).toBe(true)
    expect(dialTicks(0).some(k => k.on)).toBe(false)
    expect(dialTicks(0.5).filter(k => k.on)).toHaveLength(DIAL_TICKS / 2)
  })

  it('starts at the top and runs clockwise, every tick inside its box', () => {
    const ticks = dialTicks(0.25)
    expect(ticks[0].x1).toBeCloseTo(40)
    expect(ticks[0].y2).toBeCloseTo(3)
    expect(ticks[DIAL_TICKS / 4].x2).toBeCloseTo(77)       // a quarter of the way round: three o'clock
    for (const k of ticks) for (const v of [k.x1, k.y1, k.x2, k.y2]) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(80) }
    expect(ticks.filter(k => k.on).every((k, i) => i < DIAL_TICKS / 4)).toBe(true)
  })
})
