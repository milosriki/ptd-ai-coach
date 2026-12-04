import { describe, expect, it } from 'vitest'
import { SESSION_EFFORTS, cleanEffort, effortSuggestion, recordEffort } from './session-effort.js'

describe('how a session felt', () => {
  it('has four answers, easiest first', () => {
    expect(SESSION_EFFORTS).toEqual(['easy', 'right', 'hard', 'max'])
    expect(cleanEffort('hard')).toBe('hard')
    expect(cleanEffort('brutal')).toBeNull()
  })

  it('suggests more after an easy one, the same after a hard one, less after a maximal one', () => {
    expect(effortSuggestion('easy')).toEqual({ delta: 2.5, unit: 'kg' })
    expect(effortSuggestion('right')).toEqual({ delta: 1.25, unit: 'kg' })
    expect(effortSuggestion('hard')).toEqual({ delta: 0, unit: 'kg' })
    expect(effortSuggestion('max')).toEqual({ delta: -2.5, unit: 'kg' })
  })

  it('speaks in pounds to a profile in pounds, in plates and not a conversion', () => {
    expect(effortSuggestion('easy', 'lb')).toEqual({ delta: 5, unit: 'lb' })
    expect(effortSuggestion('right', 'lb')).toEqual({ delta: 2.5, unit: 'lb' })
    expect(effortSuggestion('max', 'lb')).toEqual({ delta: -5, unit: 'lb' })
    expect(effortSuggestion('nonsense', 'lb')).toBeNull()
  })

  it('records the answer on the workout and nothing else, and a second tap takes it back', () => {
    const w = { id: 'w1', entries: [{ id: '0025', sets: [{ w: 80, r: 8, done: true }] }] }
    const before = JSON.stringify(w.entries)
    expect(recordEffort(w, 'easy')).toBe(true)
    expect(w.ptdEffort).toBe('easy')
    expect(JSON.stringify(w.entries)).toBe(before)
    recordEffort(w, 'hard')
    expect(w.ptdEffort).toBe('hard')
    recordEffort(w, 'hard')
    expect(w.ptdEffort).toBeUndefined()
    recordEffort(w, 'nonsense')
    expect(w.ptdEffort).toBeUndefined()
    expect(recordEffort(null, 'easy')).toBe(false)
  })
})
