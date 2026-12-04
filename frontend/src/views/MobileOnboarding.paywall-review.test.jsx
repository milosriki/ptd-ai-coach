// @vitest-environment happy-dom
// App Store review fixes on the iPhone paywall (PtdMobileOnboarding, step 'ios_offer'):
// 5.1.1(v) a person who just made an account can delete it before subscribing;
// 3.1.2(c) Terms of Use and Privacy Policy sit next to the price and renewal text;
// 3.1.1 "Forgot password?" opens my.ptdcoach.ai with app=ios so the site shows no purchase path.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MobileOnboarding from './MobileOnboarding.jsx'
import { useStore } from '../store/useStore.js'
import { _resetRevenueCatState, loadBrainSession, clearBrainSession } from '../lib/ptd-mobile-auth.js'
import { _setLangState } from '../lib/i18n-core.js'

vi.mock('../lib/mobile.js', async orig => ({
  ...(await orig()),
  MOBILE: true,
  nativePlatform: vi.fn(async () => 'ios'),
}))

let host, root

const setInput = async (el, value) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
const findBtn = text => [...host.querySelectorAll('button')].find(b => b.textContent.trim() === text)
const findLink = text => [...host.querySelectorAll('a')].find(a => a.textContent.trim() === text)
const flush = () => act(async () => { await new Promise(r => setTimeout(r, 10)) })
const click = async el => {
  expect(el).toBeTruthy()
  await act(async () => { el.click() })
  await flush()
}

const monthlyPkg = { identifier: '$rc_monthly', packageType: 'MONTHLY', product: { priceString: 'AED 369.00' } }
const purchases = () => ({
  configure: vi.fn(async () => {}),
  logIn: vi.fn(async () => ({})),
  getOfferings: vi.fn(async () => ({ current: { monthly: monthlyPkg, availablePackages: [monthlyPkg] } })),
  restorePurchases: vi.fn(async () => ({ customerInfo: { entitlements: { active: {} } } })),
  purchasePackage: vi.fn(),
})

function server({ deleteStatus = 200 } = {}) {
  return vi.fn(async url => {
    if (url.endsWith('/api/auth/mobile-session')) {
      return { ok: true, status: 200, json: async () => ({ userId: 'usr_new_1', email: 'new@example.com', active: false, sessionToken: 'tok_new_1' }) }
    }
    if (url.endsWith('/api/auth/mobile-session/delete-account')) {
      return deleteStatus === 200
        ? { ok: true, status: 200, json: async () => ({ ok: true }) }
        : { ok: false, status: deleteStatus, json: async () => ({ ok: false, code: 'protected' }) }
    }
    return { ok: false, status: 404, json: async () => ({}) }
  })
}

async function reachPaywall(fetchFn) {
  await act(async () => {
    root.render(<MobileOnboarding platformOverride="ios" authDeps={{ fetchFn, Purchases: purchases(), sleep: async () => {} }} />)
  })
  await pastWelcome()
  await click(findBtn('Create account'))
  await setInput(host.querySelector('#ptd-name'), 'New Person')
  await setInput(host.querySelector('#ptd-email'), 'new@example.com')
  await setInput(host.querySelector('#ptd-password'), 'a-long-password-1')
  await click(findBtn('Create account'))
  expect(host.textContent).toContain('Your PTD AI Coach membership')
}

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  vi.stubEnv('VITE_PTD_COACH', '1')
  vi.stubEnv('VITE_REVENUECAT_IOS_KEY', 'appl_test_key_123')
  _setLangState('en', null, null, null)
  _resetRevenueCatState()
  await clearBrainSession()
  useStore.setState({ connectWithProvider: vi.fn(async () => {}), config: { ptdMode: true, brainUrl: 'https://my.ptdcoach.ai' } })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(async () => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  await act(async () => { root.unmount() })
  host.remove()
})

// A returning member's path on the iPhone (the welcome screen of the best flow comes first).
const pastWelcome = async () => {
  const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'I already have an account')
  if (b) await act(async () => { b.click() })
}

describe('iPhone paywall: delete account before subscribing (5.1.1(v))', () => {
  it('confirms what is deleted, deletes with the session token, clears the session and returns to sign-in', async () => {
    const fetchFn = server()
    await reachPaywall(fetchFn)
    expect((await loadBrainSession())?.sessionToken).toBe('tok_new_1')

    await click(findBtn('Delete account'))
    expect(host.textContent).toContain('cannot be undone')
    expect(host.textContent).toMatch(/sign-in/i)
    expect(fetchFn).not.toHaveBeenCalledWith(expect.stringContaining('delete-account'), expect.anything())

    await click(findBtn('Delete forever'))
    const call = fetchFn.mock.calls.find(([u]) => u.endsWith('/api/auth/mobile-session/delete-account'))
    expect(call).toBeTruthy()
    expect(call[1].headers.Authorization).toBe('Bearer tok_new_1')
    expect(await loadBrainSession()).toBeNull()
    expect(host.textContent).toContain('Sign in to PTD AI Coach')
    expect(host.textContent).toContain('Your account was deleted.')
    expect(host.textContent).not.toContain('Your PTD AI Coach membership')
  })

  it('Keep my account goes back to the paywall and deletes nothing', async () => {
    const fetchFn = server()
    await reachPaywall(fetchFn)
    await click(findBtn('Delete account'))
    await click(findBtn('Keep my account'))
    expect(host.textContent).not.toContain('cannot be undone')
    expect(findBtn('Delete account')).toBeTruthy()
    expect(fetchFn.mock.calls.some(([u]) => u.endsWith('/delete-account'))).toBe(false)
  })

  it('a refused deletion says so and keeps the account and session', async () => {
    const fetchFn = server({ deleteStatus: 409 })
    await reachPaywall(fetchFn)
    await click(findBtn('Delete account'))
    await click(findBtn('Delete forever'))
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('support@ptdcoach.ai')
    expect((await loadBrainSession())?.sessionToken).toBe('tok_new_1')
    expect(host.textContent).not.toContain('Sign in to PTD AI Coach')
  })
})

describe('iPhone paywall: Terms of Use and Privacy Policy (3.1.2(c))', () => {
  it('shows both links next to the price and renewal text and opens them in the in-app browser', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    await reachPaywall(server())
    const terms = findLink('Terms of Use')
    const privacy = findLink('Privacy Policy')
    expect(terms?.getAttribute('href')).toBe('https://my.ptdcoach.ai/terms')
    expect(privacy?.getAttribute('href')).toBe('https://my.ptdcoach.ai/privacy')
    const renewal = [...host.querySelectorAll('p')].find(p => p.textContent.includes('automatically renews'))
    expect(renewal.nextElementSibling.contains(terms)).toBe(true)
    await click(terms)
    await click(privacy)
    expect(open.mock.calls.map(c => c[0])).toEqual(['https://my.ptdcoach.ai/terms', 'https://my.ptdcoach.ai/privacy'])
  })
})

describe('Forgot password opens my.ptdcoach.ai without a purchase path (3.1.1)', () => {
  it('iOS adds app=ios', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    await act(async () => { root.render(<MobileOnboarding platformOverride="ios" />) })
    await pastWelcome()
    await click(findBtn('Forgot password?'))
    await vi.waitFor(() => expect(open).toHaveBeenCalledWith('https://my.ptdcoach.ai/reset-password?app=ios', '_blank', 'noopener,noreferrer'))
  })

  it('Android keeps the plain page', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    await act(async () => { root.render(<MobileOnboarding platformOverride="android" />) })
    await click(findBtn('Forgot password?'))
    await vi.waitFor(() => expect(open).toHaveBeenCalledWith('https://my.ptdcoach.ai/reset-password', '_blank', 'noopener,noreferrer'))
  })
})
