import { describe, expect, it } from 'vitest'
import { BURST_MS, CELEBRATION_SPARKS, SET_SPARKS, SPARK_PALETTE, burstFrame, sparkAt } from './particles.js'

describe('the spark burst', () => {
  it('is 18 sparks for a set and 44 for a finished workout, under a second', () => {
    expect(SET_SPARKS).toBe(18)
    expect(CELEBRATION_SPARKS).toBe(44)
    expect(BURST_MS).toBeLessThan(1000)
  })

  it('starts at the origin, fully drawn', () => {
    for (const s of burstFrame(SET_SPARKS, 0)) {
      expect(s.x).toBeCloseTo(0)
      expect(s.y).toBeCloseTo(0)
      expect(s.a).toBe(1)
      expect(s.r).toBeGreaterThanOrEqual(3)
    }
  })

  it('ends faded out and small, away from the origin', () => {
    const end = burstFrame(CELEBRATION_SPARKS, 1)
    for (const s of end) {
      expect(s.a).toBe(0)
      expect(s.r).toBeGreaterThanOrEqual(1.5)
    }
    // gravity brings the slow upward ones back near the start; the burst as a whole has spread
    const far = end.map(s => Math.hypot(s.x, s.y))
    expect(Math.max(...far)).toBeGreaterThan(100)
    expect(far.reduce((a, b) => a + b, 0) / far.length).toBeGreaterThan(60)
  })

  it('spreads around the whole circle, not to one side', () => {
    const f = burstFrame(SET_SPARKS, 0.3)
    expect(f.some(s => s.x > 5) && f.some(s => s.x < -5)).toBe(true)
    expect(f.some(s => s.y > 5) && f.some(s => s.y < -5)).toBe(true)
  })

  it('is the same every time and clamps time outside 0 to 1', () => {
    expect(sparkAt(5, 18, 0.4)).toEqual(sparkAt(5, 18, 0.4))
    expect(sparkAt(5, 18, -1)).toEqual(sparkAt(5, 18, 0))
    expect(sparkAt(5, 18, 9)).toEqual(sparkAt(5, 18, 1))
  })

  it('cycles the four colours', () => {
    expect(burstFrame(8, 0.5).map(s => s.color)).toEqual([...SPARK_PALETTE, ...SPARK_PALETTE])
  })
})
