// @vitest-environment happy-dom

/* The zone a reminder goes out by is the phone's own, written again on every load so a member
   who travels gets it at the new local time. Meal reminders have their own switch
   (S.ptdReminderMode): they follow the phone with the workout reminder off. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../lib/api.js', () => ({ api: vi.fn(), setRemoteAuth: vi.fn() }))
vi.mock('./useUI.js', () => ({ useUI: { getState: () => ({ toast: vi.fn(), stopRest: vi.fn(), abandonWork: vi.fn() }) } }))

import { api } from '../lib/api.js'
import { DEF, useStore } from './useStore.js'

const clone = value => JSON.parse(JSON.stringify(value))
const USER = { id: 'user-1', name: 'One' }
const fresh = { offline: false, pending: false, auth: false, lastError: null, lastSynced: 0, server: null }
const HERE = Intl.DateTimeFormat().resolvedOptions().timeZone
// A zone the test machine is not in: the one the profile was last saved from.
const AWAY = HERE === 'Pacific/Apia' ? 'Pacific/Fiji' : 'Pacific/Apia'

const bootWith = async S => {
  api.mockImplementation(async (path, o) => {
    if (path === '/api/config') return { allow_guest: true }
    if (path === '/api/me') return { user: USER }
    if (path === '/api/data' && o?.method === 'PUT') return { rev: 2 }
    if (path === '/api/data') return { state: S, rev: 1 }
    throw new Error('unexpected ' + path)
  })
  useStore.setState({ S: clone(S), user: USER, ready: false })
  await useStore.getState().boot()
  return useStore.getState().S
}
const saved = more => ({ ...clone(DEF), _ts: 100, reminder: { ...DEF.reminder, on: false, tz: AWAY }, ...more })

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gym_owner', USER.id)
  api.mockReset()
  useStore.setState({ S: clone(DEF), user: null, ready: false, sync: { ...fresh }, config: null })
})
afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
  useStore.setState({ S: clone(DEF), user: null, ready: false, sync: { ...fresh }, config: null })
})

describe('the reminder zone on load', () => {
  it('meal reminders follow the phone with the workout reminder off', async () => {
    const S = await bootWith(saved({ ptdReminderMode: 'meals', ptdMealTimes: { lunch: '13:00' } }))
    expect(S.reminder.tz).toBe(HERE)
    expect(S.reminder.on).toBe(false)   // the workout reminder is not switched on by this
  })

  it('a workout reminder that is on follows the phone, as it did', async () => {
    const S = await bootWith({ ...saved(), reminder: { ...DEF.reminder, on: true, tz: AWAY } })
    expect(S.reminder.tz).toBe(HERE)
  })

  it('with every reminder off the saved zone is left as it is', async () => {
    const S = await bootWith(saved({ ptdReminderMode: 'off' }))
    expect(S.reminder.tz).toBe(AWAY)
  })
})
