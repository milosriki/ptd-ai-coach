// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

/* syncReminder hands what it scheduled to the background check (lib/nudge-check.js), and nothing
   once nothing is scheduled: the check follows the notifications, never the other way round. */
const mocks = vi.hoisted(() => ({ perm: 'granted', schedule: vi.fn(async () => {}), arm: vi.fn(async () => true) }))
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    cancel: vi.fn(async () => {}),
    checkPermissions: async () => ({ display: mocks.perm }),
    requestPermissions: async () => ({ display: mocks.perm }),
    schedule: (...a) => mocks.schedule(...a),
  }
}))
vi.mock('./nudge-check.js', () => ({ armNudgeCheck: (...a) => mocks.arm(...a) }))

import { isoOf } from './format.js'
import { syncReminder, setRemoteMissedWorkout, openLocalMissedWorkout } from './mobile.js'

const S = reminder => ({ reminder, routines: [{ id: 'push', name: 'Push' }], week: { 0: ['push'], 1: ['push'], 2: ['push'], 3: ['push'], 4: ['push'], 5: ['push'], 6: ['push'] }, workouts: [] })

beforeEach(() => { mocks.perm = 'granted'; mocks.schedule.mockClear(); mocks.arm.mockClear() })

describe('syncReminder and the background check', () => {
  it('leaves workout reminders in place and restores only the missed follow-up when remote delivery stops', async () => {
    const state = S({ on: true, nudge: true, time: '08:00' })
    state.workouts = [{ d: isoOf(new Date()) }]
    const scheduled = () => mocks.schedule.mock.lastCall[0].notifications
    setRemoteMissedWorkout(true)
    await syncReminder(state)
    expect(scheduled().some(n => n.id >= 1000 && n.id < 1060)).toBe(true)
    expect(scheduled().some(n => n.extra?.kind === 'missed_workout')).toBe(false)
    setRemoteMissedWorkout(false)
    await syncReminder(state)
    const fallback = scheduled().find(n => n.extra?.kind === 'missed_workout')
    expect(fallback).toBeTruthy()
    window.location.hash = '/home'
    openLocalMissedWorkout({ notification: { id: 1010 } })
    expect(window.location.hash).toBe('#/home')
    openLocalMissedWorkout({ notification: fallback })
    expect(window.location.hash).toBe('#/coach')
    window.location.hash = '/home'
    openLocalMissedWorkout({ notification: { id: 2002 } })
    expect(window.location.hash).toBe('#/coach')
  })

  it('hands over exactly what it scheduled', async () => {
    const state = S({ on: true, nudge: true, time: '08:00' })
    expect(await syncReminder(state)).toBe(true)
    const scheduled = mocks.schedule.mock.calls[0][0].notifications
    expect(scheduled.length).toBeGreaterThan(0)
    expect(mocks.arm).toHaveBeenCalledWith(state, scheduled)
  })
  it('the reminder off, or no permission: the check is handed nothing', async () => {
    await syncReminder(S({ on: false }))
    mocks.perm = 'denied'
    await syncReminder(S({ on: true, nudge: true, time: '08:00' }))
    expect(mocks.arm.mock.calls.map(c => c[1])).toEqual([[], []])
    expect(mocks.schedule).not.toHaveBeenCalled()
  })
})
