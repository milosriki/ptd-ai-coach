// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  routeForPushAction,
  startNativePush,
  registerNativePushToken,
  deregisterNativePushToken,
  readStoredPushToken,
} from './native-push-client.js'
vi.mock('./mobile.js', async original => ({ ...(await original()), setRemoteMissedWorkout: vi.fn() }))
import { setRemoteMissedWorkout } from './mobile.js'
import { saveBrainSession, clearBrainSession } from './ptd-mobile-auth.js'

beforeEach(async () => {
  vi.clearAllMocks()
  localStorage.clear()
  await clearBrainSession()
})

afterEach(async () => {
  localStorage.clear()
  await clearBrainSession()
})

describe('lib/native-push-client', () => {
  it('routes ptdcoach://coach and falls back safely to /coach for arbitrary URLs', () => {
    expect(routeForPushAction({ notification: { data: { url: 'ptdcoach://coach' } } })).toBe('/coach')
    expect(routeForPushAction({ notification: { data: { url: 'ptdcoach://stats' } } })).toBe('/stats')
    expect(routeForPushAction({ notification: { data: { url: 'https://evil.example/phish' } } })).toBe('/coach')
    expect(routeForPushAction({})).toBe('/coach')
  })

  it('uses remote missed reminders only after the configured server confirms this token', async () => {
    const args = { platform: 'ios', sessionToken: 'session', config: { remoteMissedWorkout: true } }
    await registerNativePushToken('token', { ...args, fetchFn: async () => ({ ok: true, json: async () => ({}) }) })
    expect(setRemoteMissedWorkout).toHaveBeenLastCalledWith(false)
    await registerNativePushToken('token', { ...args, fetchFn: async () => ({
      ok: true, json: async () => ({ ok: true, registered: true, platform: 'ios' })
    }) })
    expect(setRemoteMissedWorkout).toHaveBeenLastCalledWith(true)
    await registerNativePushToken('token', { ...args, fetchFn: async () => ({ ok: false }) })
    expect(setRemoteMissedWorkout).toHaveBeenLastCalledWith(false)
    await registerNativePushToken('token', { ...args, config: {}, fetchFn: async () => ({ ok: true }) })
    expect(setRemoteMissedWorkout).toHaveBeenLastCalledWith(false)
  })

  it('keeps local fallback when an outstanding registration returns after logout', async () => {
    let finish
    const fetchFn = vi.fn((url, init) => init.method === 'POST'
      ? new Promise(resolve => { finish = resolve })
      : Promise.resolve({ ok: true }))
    const options = { platform: 'android', sessionToken: 'session', config: { remoteMissedWorkout: true }, fetchFn }
    const registering = registerNativePushToken('token', options)
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
    const logout = deregisterNativePushToken(options)
    finish({ ok: true, status: 200, json: async () => ({ ok: true, registered: true, platform: 'android' }) })
    await Promise.all([registering, logout])
    expect(setRemoteMissedWorkout).not.toHaveBeenCalledWith(true)
    expect(setRemoteMissedWorkout).toHaveBeenLastCalledWith(false)
    expect(fetchFn.mock.calls.map(([, init]) => init.method)).toEqual(['POST', 'DELETE'])
  })
  it('wires pushNotificationActionPerformed to nav(/coach) and registers/deregisters tokens against Zone B', async () => {
    await saveBrainSession({ userId: 'u1', email: 'm@example.com', sessionToken: 'sess_tok_1', brainUrl: 'https://my.ptdcoach.ai' })

    const listeners = {}
    const PushNotifications = {
      addListener: vi.fn(async (ev, fn) => {
        listeners[ev] = fn
        return { remove: vi.fn(() => { delete listeners[ev] }) }
      }),
      checkPermissions: vi.fn(async () => ({ receive: 'granted' })),
      register: vi.fn(async () => {}),
    }
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200 }))
    const nav = vi.fn()

    const stop = await startNativePush({ nav, mobile: true, deps: { PushNotifications, fetchFn } })
    expect(PushNotifications.register).toHaveBeenCalledTimes(1)

    // Receiving a native token registers it with Zone B /api/push/register
    await listeners.registration({ value: 'apns_device_token_abc' })
    expect(readStoredPushToken()).toBe('apns_device_token_abc')
    expect(fetchFn).toHaveBeenCalledWith('https://my.ptdcoach.ai/api/push/register', expect.objectContaining({
      method: 'POST',
      headers: expect.objectContaining({ Authorization: 'Bearer sess_tok_1' }),
    }))

    // Tapping a notification opens /coach
    listeners.pushNotificationActionPerformed({ notification: { data: { url: 'ptdcoach://coach' } } })
    expect(nav).toHaveBeenCalledWith('/coach')

    // Signing out deregisters the token from Zone B and clears local storage
    const delRes = await deregisterNativePushToken({ fetchFn })
    expect(delRes).toEqual({ ok: true, hadToken: true })
    expect(fetchFn).toHaveBeenLastCalledWith('https://my.ptdcoach.ai/api/push/register?token=apns_device_token_abc', expect.objectContaining({
      method: 'DELETE',
      headers: expect.objectContaining({ Authorization: 'Bearer sess_tok_1' }),
    }))
    expect(readStoredPushToken()).toBe('')

    // Direct register with empty token is a safe no-op
    expect(await registerNativePushToken('', { fetchFn })).toEqual({ ok: false, skipped: 'empty_token' })

    stop()
    expect(listeners.pushNotificationActionPerformed).toBeUndefined()
  })

  it('relays the token through the app server when the phone holds no Zone B session (0 push_tokens in production)', async () => {
    const fetchFn = vi.fn()
    const relayFn = vi.fn(async () => ({ ok: true, linked: true }))
    const r = await registerNativePushToken('apns_relay_token_123', { platform: 'ios', fetchFn, relayFn })
    expect(r).toEqual({ ok: true, via: 'relay', linked: true })
    expect(fetchFn).not.toHaveBeenCalled()
    expect(relayFn).toHaveBeenCalledWith('POST', { token: 'apns_relay_token_123', platform: 'ios' })
    // Remote missed-workout reminders still wait for a direct Zone B receipt.
    expect(setRemoteMissedWorkout).toHaveBeenLastCalledWith(false)
  })

  it('an unlinked or failed relay is not counted as registered, and is logged without the token', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    expect(await registerNativePushToken('apns_relay_token_123', { platform: 'ios', relayFn: async () => ({ ok: false, linked: false }) }))
      .toEqual({ ok: false, via: 'relay', linked: false })
    const err = Object.assign(new Error('nope'), { status: 503 })
    expect(await registerNativePushToken('apns_relay_token_123', { platform: 'ios', relayFn: async () => { throw err } }))
      .toEqual({ ok: false, via: 'relay', status: 503 })
    const lines = info.mock.calls.map(c => String(c[0]))
    expect(lines.some(l => l.includes('relay_not_linked'))).toBe(true)
    expect(lines.some(l => l.includes('relay_failed'))).toBe(true)
    expect(lines.join(' ')).not.toContain('apns_relay_token_123')
    info.mockRestore()
  })

  it('a relayed token is removed through the relay at sign-out, so a shared phone stops getting the last member\'s pushes', async () => {
    const relayFn = vi.fn(async (method) => method === 'POST' ? { ok: true, linked: true } : { ok: true })
    await registerNativePushToken('apns_relay_token_123', { platform: 'ios', relayFn })
    const fetchFn = vi.fn()
    expect(await deregisterNativePushToken({ fetchFn, relayFn })).toEqual({ ok: true, hadToken: true })
    expect(relayFn).toHaveBeenLastCalledWith('DELETE', { token: 'apns_relay_token_123' })
    expect(fetchFn).not.toHaveBeenCalled()
    expect(readStoredPushToken()).toBe('')
  })

  it('a token registered directly is removed directly, without the relay', async () => {
    await saveBrainSession({ userId: 'u1', email: 'm@example.com', sessionToken: 'sess_tok_1', brainUrl: 'https://my.ptdcoach.ai' })
    const fetchFn = vi.fn(async () => ({ ok: true, status: 200 }))
    const relayFn = vi.fn()
    await registerNativePushToken('apns_direct_token_1', { platform: 'ios', fetchFn, relayFn })
    expect(await deregisterNativePushToken({ fetchFn, relayFn })).toEqual({ ok: true, hadToken: true })
    expect(relayFn).not.toHaveBeenCalled()
  })
})
