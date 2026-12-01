import { describe, expect, it } from 'vitest'
import { applyPtdDefaults, newPtdMember } from './ptd-member.js'

describe('a new PTD member gets weekly reviews the scheduler can run', () => {
  it('writes the weekly slot object, not the string the scheduler never read', () => {
    const s = applyPtdDefaults({ coach: { cadence: 'off' } }, 'Asia/Dubai')
    expect(s.coach.cadence).toEqual({ weekly: { day: 0, time: '18:00' } })
    expect(s.reminder).toMatchObject({ on: true, nudge: true, tz: 'Asia/Dubai' })
    expect(s.modules).toMatchObject({ coach: true, seasonal: false, checkin: false })
  })

  it('repairs the bare "weekly" written before 2 Dec 2026, and keeps a member\'s own cadence and reminder', () => {
    expect(applyPtdDefaults({ coach: { cadence: 'weekly' } }).coach.cadence).toEqual({ weekly: { day: 0, time: '18:00' } })
    const own = applyPtdDefaults({ coach: { cadence: { everyWorkouts: 4 } }, reminder: { on: true, nudge: false, tz: 'Europe/London' } })
    expect(own.coach.cadence).toEqual({ everyWorkouts: 4 })
    expect(own.reminder).toEqual({ on: true, nudge: false, tz: 'Europe/London' })
  })

  it('a member whose only data is the quiz profile is still new; logged work or a review makes them not new', () => {
    expect(newPtdMember({ coach: { profile: { goal: 'fat_loss' } } })).toBe(true)
    expect(newPtdMember({ workouts: [{ id: 'w1' }] })).toBe(false)
    expect(newPtdMember({ routines: [{ id: 'r1' }] })).toBe(false)
    expect(newPtdMember({ coach: { lastReview: { at: 1 } } })).toBe(false)
  })
})
