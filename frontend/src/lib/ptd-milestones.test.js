import { describe, expect, it } from 'vitest'
import { HABIT_MILESTONE, STREAK_MILESTONES, milestoneDue, milestoneMarks, seenAfter } from './ptd-milestones.js'

describe('the streak milestones', () => {
  it('are 3, 10, 50, 100 and 365 days, and the 66-day habit', () => {
    expect(STREAK_MILESTONES).toEqual([3, 10, 50, 100, 365])
    expect(HABIT_MILESTONE).toBe('habit-66')
  })

  it('nothing is due before the first one', () => {
    expect(milestoneDue({ streak: 2, habitDays: 10, seen: [] })).toBeNull()
    expect(milestoneDue({})).toBeNull()
  })

  it('is due when the day streak first reaches one', () => {
    expect(milestoneDue({ streak: 3, habitDays: 3, seen: [] })).toEqual({ id: 'streak-3', kind: 'streak', n: 3, covers: ['streak-3'] })
    expect(milestoneDue({ streak: 10, seen: ['streak-3'] })).toEqual({ id: 'streak-10', kind: 'streak', n: 10, covers: ['streak-10'] })
  })

  it('is shown once: a seen milestone is not due again, after a break included', () => {
    expect(milestoneDue({ streak: 3, seen: ['streak-3'] })).toBeNull()
    expect(milestoneDue({ streak: 4, seen: ['streak-3'] })).toBeNull()
  })

  it('a member already past several sees the highest once, and the lower ones go with it', () => {
    expect(milestoneDue({ streak: 57, seen: ['streak-3'] })).toEqual({ id: 'streak-50', kind: 'streak', n: 50, covers: ['streak-10', 'streak-50'] })
  })

  it('the 66-day habit figure is its own milestone, after any streak one', () => {
    expect(milestoneDue({ streak: 1, habitDays: 66, seen: [] })).toEqual({ id: 'habit-66', kind: 'habit', n: 66, covers: ['habit-66'] })
    expect(milestoneDue({ streak: 10, habitDays: 70, seen: ['streak-3'] }).id).toBe('streak-10')
    expect(milestoneDue({ streak: 10, habitDays: 70, seen: ['streak-3', 'streak-10'] }).id).toBe('habit-66')
    expect(milestoneDue({ streak: 10, habitDays: 65, seen: ['streak-3', 'streak-10'] })).toBeNull()
  })

  it('reads a broken seen list as nothing seen', () => {
    expect(milestoneDue({ streak: 3, seen: 'junk' }).id).toBe('streak-3')
  })

  it('remembers what was shown without doubles', () => {
    expect(seenAfter(['streak-3'], ['streak-3', 'streak-10'])).toEqual(['streak-3', 'streak-10'])
    expect(seenAfter(undefined, ['habit-66'])).toEqual(['habit-66'])
  })

  it('marks the reached ones on the row', () => {
    expect(milestoneMarks(12)).toEqual([{ n: 3, on: true }, { n: 10, on: true }, { n: 50, on: false }, { n: 100, on: false }, { n: 365, on: false }])
  })
})
