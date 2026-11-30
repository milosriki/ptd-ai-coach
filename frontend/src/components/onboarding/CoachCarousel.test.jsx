import { describe, expect, it } from 'vitest'
import { COACHES } from '../../lib/ptd-coaches.js'
import { COACH_TEXT } from './CoachCarousel.jsx'

// The carousel says each coach's lines through literal t() calls (so they can be translated);
// lib/ptd-coaches.js holds the same English as data for the other rooms. One must not drift
// from the other.
describe('the coach lines on the carousel', () => {
  it('are the same English as the personas themselves', () => {
    expect(Object.keys(COACH_TEXT)).toEqual(COACHES.map(c => c.id))
    for (const c of COACHES) expect(COACH_TEXT[c.id]()).toEqual({ role: c.role, focus: c.focus, tagline: c.tagline, quote: c.quote })
  })
})
