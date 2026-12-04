// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

/* The meal reminders on the phone (lib/meal-local-reminder.js) ride syncReminder with the workout
   and check-in reminders: cancelled and queued again on every sync, gone when the member turns
   them off or clears a time, and a tap on one opens the Food room. */
const mocks = vi.hoisted(() => ({
  perm: 'granted',
  schedule: vi.fn(async () => {}),
  cancel: vi.fn(async () => {}),
  arm: vi.fn(async () => true),
  listeners: {},
}))
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    cancel: (...a) => mocks.cancel(...a),
    checkPermissions: async () => ({ display: mocks.perm }),
    requestPermissions: async () => ({ display: mocks.perm }),
    schedule: (...a) => mocks.schedule(...a),
    addListener: async (name, fn) => { mocks.listeners[name] = fn; return { remove: async () => {} } },
  }
}))
vi.mock('@capacitor/app', () => ({ App: { addListener: async () => ({ remove: async () => {} }) } }))
vi.mock('./nudge-check.js', () => ({ armNudgeCheck: (...a) => mocks.arm(...a) }))
vi.mock('./gym-reminder.js', () => ({ pushGymStatus: () => {} }))

import { syncReminder, openLocalMealReminder, openLocalMissedWorkout } from './mobile.js'
import { MEAL_ID_BASE } from './meal-local-reminder.js'

const meals = (mode, times, more = {}) => ({ routines: [], week: {}, workouts: [], reminder: { on: false }, ptdReminderMode: mode, ptdMealTimes: times, ...more })
const scheduled = () => mocks.schedule.mock.lastCall[0].notifications
const cancelled = () => mocks.cancel.mock.lastCall[0].notifications.map(n => n.id)
const MEAL_ID_LIST = [MEAL_ID_BASE, MEAL_ID_BASE + 1, MEAL_ID_BASE + 2, MEAL_ID_BASE + 3]

beforeEach(() => {
  mocks.perm = 'granted'
  mocks.schedule.mockClear(); mocks.cancel.mockClear(); mocks.arm.mockClear()
})

describe('syncReminder queues the meal reminders', () => {
  it('with only meal reminders set, each time the member set is queued as a repeating notification', async () => {
    expect(await syncReminder(meals('meals', { breakfast: '07:30', dinner: '19:00' }, { ptdName: 'Sara' }))).toBe(true)
    expect(scheduled().map(n => [n.id, n.schedule.on])).toEqual([
      [MEAL_ID_BASE, { hour: 7, minute: 30 }],
      [MEAL_ID_BASE + 2, { hour: 19, minute: 0 }],
    ])
    expect(scheduled()[0].body).toBe('Morning, Sara. A photo of breakfast takes a few seconds.')
  })

  it('every sync cancels every meal id first, so a cleared time or a mode turned off leaves nothing behind', async () => {
    await syncReminder(meals('meals', { breakfast: '07:30', lunch: '13:00' }))
    expect(cancelled()).toEqual(expect.arrayContaining(MEAL_ID_LIST))
    // the lunch time cleared: breakfast only
    await syncReminder(meals('meals', { breakfast: '07:30' }))
    expect(cancelled()).toEqual(expect.arrayContaining(MEAL_ID_LIST))
    expect(scheduled().map(n => n.id)).toEqual([MEAL_ID_BASE])
    // turned off: cancelled, nothing queued
    mocks.schedule.mockClear()
    await syncReminder(meals('off', { breakfast: '07:30' }))
    expect(cancelled()).toEqual(expect.arrayContaining(MEAL_ID_LIST))
    expect(mocks.schedule).not.toHaveBeenCalled()
  })

  it('sits beside the workout reminder rather than replacing it', async () => {
    const S = { ...meals('daily', { daily: '12:00' }), reminder: { on: true, time: '08:00' }, routines: [{ id: 'push', name: 'Push' }], week: { 0: ['push'], 1: ['push'], 2: ['push'], 3: ['push'], 4: ['push'], 5: ['push'], 6: ['push'] } }
    await syncReminder(S)
    const ids = scheduled().map(n => n.id)
    expect(ids).toContain(MEAL_ID_BASE + 3)
    expect(ids.some(id => id >= 1000 && id < 1060)).toBe(true)
    // the background check is about the workout: it is never handed a meal reminder
    expect(mocks.arm.mock.lastCall[1].some(n => n.id >= MEAL_ID_BASE && n.id < MEAL_ID_BASE + 4)).toBe(false)
  })

  it('no permission: nothing is queued, and no dialog without the member asking', async () => {
    mocks.perm = 'denied'
    expect(await syncReminder(meals('meals', { lunch: '13:00' }))).toBe(false)
    expect(mocks.schedule).not.toHaveBeenCalled()
  })
})

describe('a tap on a meal reminder', () => {
  it('opens the Food room, and only for a meal reminder', () => {
    window.location.hash = '/home'
    openLocalMealReminder({ notification: { id: 1010 } })
    expect(window.location.hash).toBe('#/home')
    openLocalMealReminder({ notification: { id: MEAL_ID_BASE + 1, extra: { kind: 'meal_reminder', route: '/food' } } })
    expect(window.location.hash).toBe('#/food')
    // one that lost its extra is still known by its id
    window.location.hash = '/home'
    openLocalMealReminder({ notification: { id: MEAL_ID_BASE + 3 } })
    expect(window.location.hash).toBe('#/food')
    // and the missed-workout route is left as it was
    window.location.hash = '/home'
    openLocalMissedWorkout({ notification: { id: MEAL_ID_BASE } })
    expect(window.location.hash).toBe('#/home')
  })

  it('goes through the tap listener the phone app registers', async () => {
    vi.stubEnv('VITE_MOBILE', '1')
    vi.resetModules()
    const m = await import('./mobile.js')
    m.initReminderSync(() => meals('off', {}))
    for (let i = 0; i < 50 && !mocks.listeners.localNotificationActionPerformed; i++) await new Promise(r => setTimeout(r, 0))
    const tapped = mocks.listeners.localNotificationActionPerformed
    expect(tapped).toBeTypeOf('function')
    window.location.hash = '/home'
    tapped({ notification: { id: MEAL_ID_BASE, extra: { kind: 'meal_reminder', route: '/food' } } })
    expect(window.location.hash).toBe('#/food')
    tapped({ notification: { id: 2001, extra: { kind: 'missed_workout', route: '/coach' } } })
    expect(window.location.hash).toBe('#/coach')
    vi.unstubAllEnvs()
  })
})
