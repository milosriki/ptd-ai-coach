// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// App Store review fixes on the iPhone paywall: a person who made an account there can delete it
// before subscribing, the legal pages open in the in-app browser, and pages of my.ptdcoach.ai
// opened from the iPhone app carry `app=ios` so the site hides sign-up, checkout and prices.

const native = vi.hoisted(() => ({ ios: false, opened: [] }))
vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => native.ios,
    getPlatform: () => (native.ios ? 'ios' : 'web'),
  },
  registerPlugin: () => ({ openSheet: async ({ url }) => { native.opened.push(url) } }),
}))

import {
  deleteMobileAccount,
  saveBrainSession,
  loadBrainSession,
  clearBrainSession,
  withIosAppFlag,
  openInAppBrowser,
  openBrainWebSurface,
  PTD_TERMS_URL,
  PTD_PRIVACY_URL,
} from './ptd-mobile-auth.js'

const ok = body => ({ ok: true, status: 200, json: async () => body })
const fail = (status, body = {}) => ({ ok: false, status, json: async () => body })

beforeEach(async () => {
  native.ios = false
  native.opened = []
  await clearBrainSession()
})
afterEach(() => vi.restoreAllMocks())

describe('deleteMobileAccount', () => {
  it('posts the Bearer session token and an explicit confirmation, then forgets the session', async () => {
    await saveBrainSession({ userId: 'u1', email: 'a@example.com', sessionToken: 'tok_1' })
    const fetchFn = vi.fn(async () => ok({ ok: true }))
    await expect(deleteMobileAccount('https://my.ptdcoach.ai/', 'tok_1', { fetchFn })).resolves.toEqual({ deleted: true })
    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [url, init] = fetchFn.mock.calls[0]
    expect(url).toBe('https://my.ptdcoach.ai/api/auth/mobile-session/delete-account')
    expect(init.method).toBe('POST')
    expect(init.headers.Authorization).toBe('Bearer tok_1')
    expect(JSON.parse(init.body)).toEqual({ confirm: 'delete-account' })
    expect(await loadBrainSession()).toBeNull()
  })

  it('keeps the session and reports the status when the server refuses', async () => {
    await saveBrainSession({ userId: 'u1', sessionToken: 'tok_1' })
    const fetchFn = vi.fn(async () => fail(409, { code: 'protected' }))
    await expect(deleteMobileAccount('https://my.ptdcoach.ai', 'tok_1', { fetchFn })).rejects.toMatchObject({ status: 409, code: 'protected' })
    expect((await loadBrainSession())?.sessionToken).toBe('tok_1')
  })

  it('says a network failure is a network failure', async () => {
    const fetchFn = vi.fn(async () => { throw new TypeError('Failed to fetch') })
    await expect(deleteMobileAccount('https://my.ptdcoach.ai', 'tok_1', { fetchFn })).rejects.toMatchObject({ code: 'network', status: 0 })
  })

  it('does not call the server without a session token', async () => {
    const fetchFn = vi.fn()
    await expect(deleteMobileAccount('https://my.ptdcoach.ai', '', { fetchFn })).rejects.toMatchObject({ status: 401 })
    expect(fetchFn).not.toHaveBeenCalled()
  })
})

describe('withIosAppFlag', () => {
  it('adds app=ios to a path or URL, keeping its query and fragment', () => {
    expect(withIosAppFlag('/reset-password')).toBe('/reset-password?app=ios')
    expect(withIosAppFlag('/?tab=nutrition')).toBe('/?tab=nutrition&app=ios')
    expect(withIosAppFlag('https://my.ptdcoach.ai/support#delete-account')).toBe('https://my.ptdcoach.ai/support?app=ios#delete-account')
    expect(withIosAppFlag('/support?app=ios')).toBe('/support?app=ios')
  })
})

describe('in-app browser', () => {
  it('legal pages are the my.ptdcoach.ai pages', () => {
    expect(PTD_TERMS_URL).toBe('https://my.ptdcoach.ai/terms')
    expect(PTD_PRIVACY_URL).toBe('https://my.ptdcoach.ai/privacy')
  })

  it('opens the in-app sheet on iOS and a browser window elsewhere', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    await openInAppBrowser(PTD_TERMS_URL)
    expect(open).toHaveBeenCalledWith(PTD_TERMS_URL, '_blank', 'noopener,noreferrer')
    native.ios = true
    await expect(openInAppBrowser(PTD_PRIVACY_URL)).resolves.toEqual({ usedSheet: true, url: PTD_PRIVACY_URL })
    expect(native.opened).toEqual([PTD_PRIVACY_URL])
    expect(open).toHaveBeenCalledTimes(1)
  })

  it('a my.ptdcoach.ai page opened from the iPhone app carries app=ios', async () => {
    native.ios = true
    await openBrainWebSurface('https://my.ptdcoach.ai', '/?tab=nutrition', { fetchFn: vi.fn() })
    expect(native.opened).toEqual(['https://my.ptdcoach.ai/?tab=nutrition&app=ios'])
  })

  it('the web build opens the same page without the flag', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    await openBrainWebSurface('https://my.ptdcoach.ai', '/?tab=nutrition', { fetchFn: vi.fn() })
    expect(open).toHaveBeenCalledWith('https://my.ptdcoach.ai/?tab=nutrition', '_blank', 'noopener,noreferrer')
  })
})
