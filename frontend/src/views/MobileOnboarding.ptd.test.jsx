// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MobileOnboarding from './MobileOnboarding.jsx'
import { useStore } from '../store/useStore.js'
import { _resetRevenueCatState } from '../lib/ptd-mobile-auth.js'
import { _setLangState } from '../lib/i18n-core.js'

const coachApiMocks = vi.hoisted(() => ({
  api: vi.fn(async () => ({ job: { id: 'server_job_1' } })),
  localAsk: vi.fn(async () => ({ job: { id: 'local_job_1' } })),
  mobile: true,
}))

const ln = vi.hoisted(() => ({ perm: 'prompt', scheduled: [] }))
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: {
  checkPermissions: async () => ({ display: ln.perm }),
  requestPermissions: async () => { ln.perm = 'granted'; return { display: 'granted' } },
  cancel: async () => {},
  schedule: async ({ notifications }) => { ln.scheduled.push(...notifications) },
} }))
vi.mock('../lib/mobile.js', async orig => ({
  ...(await orig()),
  get MOBILE() { return coachApiMocks.mobile },
  nativePlatform: vi.fn(async () => 'ios'),
}))
vi.mock('../lib/api.js', async orig => ({
  ...(await orig()),
  api: (...a) => coachApiMocks.api(...a),
}))
vi.mock('../lib/coach-local.js', () => ({
  localAsk: (...a) => coachApiMocks.localAsk(...a),
  setNotifier: vi.fn(),
}))
vi.mock('../lib/coach-consent.js', () => ({
  consentTarget: () => null,
  hasAiConsent: async () => true,
  allowAi: async () => {},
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
const flush = () => act(async () => { await new Promise(r => setTimeout(r, 10)) })
const clickAndFlush = async el => {
  expect(el).toBeTruthy()
  await act(async () => { el.click() })
  await flush()
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  vi.clearAllMocks()
  vi.stubEnv('VITE_PTD_COACH', '1')
  vi.stubEnv('VITE_REVENUECAT_IOS_KEY', 'appl_test_key_123')
  _setLangState('en', null, null, null)
  _resetRevenueCatState()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(async () => {
  vi.unstubAllEnvs()
  await act(async () => { root.unmount() })
  host.remove()
})

// A returning member's path on the iPhone (the welcome screen of the best flow comes first).
const pastWelcome = async () => {
  const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === 'I already have an account')
  if (b) await act(async () => { b.click() })
}

describe('PTD Auth-First MobileOnboarding (iOS dual-door, Android sign-in-only) & BYOK gate', () => {
  it('Android: sign-in-only with visible labels, zero checkout URL/price/CTA, and calm inactive recovery', async () => {
    const connectWithProvider = vi.fn(async () => {})
    useStore.setState({ connectWithProvider, config: { ptdMode: true, brainUrl: 'https://my.ptdcoach.ai' } })

    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ userId: 'usr_and_1', email: 'member@example.com', active: false, sessionToken: 'tok_and_1' }),
    }))

    await act(async () => {
      root.render(<MobileOnboarding platformOverride="android" authDeps={{ fetchFn }} />)
    })

    // Signed out Android: visible Email/Password labels, primary Sign in, neutral footnote, ZERO price/URL/Create account
    expect(host.textContent).toContain('Sign in to PTD AI Coach')
    expect(host.querySelector('label[for="ptd-email"]')?.textContent).toBe('Email')
    expect(host.querySelector('label[for="ptd-password"]')?.textContent).toBe('Password')
    expect(host.textContent).toContain('Available for active PTD AI Coach members.')
    expect(findBtn('Create account')).toBeUndefined()
    expect(host.textContent).not.toMatch(/AED|367|https?:\/\/|Subscribe|checkout/i)

    // Submit sign-in for inactive Android member -> Android OPERATE inactive screen (still zero checkout/price!)
    await setInput(host.querySelector('#ptd-email'), 'member@example.com')
    await setInput(host.querySelector('#ptd-password'), 'secretpass123')
    await clickAndFlush(findBtn('Sign in'))

    expect(host.textContent).toContain('No active membership on this account')
    expect(host.textContent).toContain('member@example.com')
    expect(findBtn('Check again')).toBeTruthy()
    expect(findBtn('Use another account')).toBeTruthy()
    expect(host.textContent).not.toMatch(/AED|367|https?:\/\/|Subscribe|checkout/i)
    expect(connectWithProvider).not.toHaveBeenCalled()
  })

  it('iOS dual-door: shows Create account toggle, RevenueCat single offer + Restore, handles cancel/empty restore, and bridges purchase -> OIDC', async () => {
    const connectWithProvider = vi.fn(async () => {})
    useStore.setState({ connectWithProvider, config: { ptdMode: true, brainUrl: 'https://my.ptdcoach.ai' } })

    const fetchFn = vi.fn(async url => {
      if (url.endsWith('/api/auth/mobile-session')) {
        return { ok: true, status: 200, json: async () => ({ userId: 'usr_ios_1', email: 'ios@example.com', active: false, sessionToken: 'tok_ios_1' }) }
      }
      if (url.endsWith('/api/billing/sync-revenuecat')) {
        return { ok: true, status: 200, json: async () => ({ active: true }) }
      }
      return { ok: false, status: 404, json: async () => ({}) }
    })

    const monthlyPkg = { identifier: '$rc_monthly', packageType: 'MONTHLY', product: { priceString: 'AED 369.00' } }
    const Purchases = new Proxy({
      configure: vi.fn(async () => {}),
      logIn: vi.fn(async () => ({ customerInfo: { entitlements: { active: {} } } })),
      getOfferings: vi.fn(async () => ({ current: { monthly: monthlyPkg, availablePackages: [monthlyPkg] } }))
        .mockResolvedValueOnce({ current: { availablePackages: [{ packageType: 'ANNUAL', product: { priceString: 'AED 999' } }] } }),
      restorePurchases: vi.fn(async () => ({ customerInfo: { entitlements: { active: {} } } })),
      purchasePackage: vi.fn()
        .mockRejectedValueOnce(Object.assign(new Error('User cancelled'), { userCancelled: true }))
        .mockResolvedValueOnce({ customerInfo: { entitlements: { active: { ptd_coach: { isActive: true } } } } }),
    }, {
      get(target, prop) {
        // A real Capacitor plugin synthesizes native methods for arbitrary property reads.
        if (prop === 'then') throw new Error('The RevenueCat plugin escaped into a Promise')
        return target[prop]
      },
    })

    await act(async () => {
      root.render(<MobileOnboarding platformOverride="ios" authDeps={{ fetchFn, Purchases, sleep: async () => {} }} />)
    })
    await pastWelcome()

    // Signed out iOS shows Create account toggle
    expect(findBtn('Create account')).toBeTruthy()

    // Sign in as inactive iOS user -> lands on iOS HYBRID offer screen
    await setInput(host.querySelector('#ptd-email'), 'ios@example.com')
    await setInput(host.querySelector('#ptd-password'), 'secretpass123')
    await clickAndFlush(findBtn('Sign in'))

    expect(Purchases.logIn).toHaveBeenCalledWith({ appUserID: 'usr_ios_1' })
    expect(host.textContent).toContain('Your PTD AI Coach membership')
    expect(findBtn('Subscribe')).toBeUndefined()
    expect(host.textContent).toContain('App Store price unavailable')
    await clickAndFlush(findBtn('Retry App Store price'))
    expect(Purchases.purchasePackage).not.toHaveBeenCalled()
    expect(host.textContent).toContain('AED 369.00/month')
    expect(host.textContent).toContain('automatically renews monthly')
    expect(findBtn('Subscribe')).toBeTruthy()
    expect(findBtn('Restore Purchases')).toBeTruthy()

    // Empty Restore shows calm Apple ID hint
    await clickAndFlush(findBtn('Restore Purchases'))
    expect(host.textContent).toContain('No App Store purchase found for this Apple ID. Subscribed on the web? Sign in with your email.')

    // Cancelled purchase returns calmly without red alert
    await clickAndFlush(findBtn('Subscribe'))
    expect(host.querySelector('[role="alert"]')).toBeNull()
    expect(host.textContent).toContain('Your PTD AI Coach membership')

    // Confirmed purchase triggers sync bridge -> completes Zone A OIDC
    await clickAndFlush(findBtn('Subscribe'))
    expect(fetchFn).toHaveBeenCalledWith('https://my.ptdcoach.ai/api/billing/sync-revenuecat', expect.objectContaining({ method: 'POST' }))
    expect(connectWithProvider).toHaveBeenCalledWith('https://ptdcoach.ai', 'PTD AI Coach', expect.any(Function))
  })

  it('a new iPhone starts with the quiz before any account; Android keeps sign-in first', async () => {
    useStore.setState({ config: { ptdMode: true, brainUrl: 'https://my.ptdcoach.ai' } })
    await act(async () => { root.render(<MemoryRouter><MobileOnboarding platformOverride="ios" /></MemoryRouter>) })
    expect(host.textContent).toContain('Your coach builds your plan in about 3 minutes')
    expect(host.querySelector('#ptd-email')).toBeNull()
    expect(host.querySelectorAll('img.coach-face')).toHaveLength(4)
    await clickAndFlush(findBtn('Get started'))
    for (let i = 0; i < 50 && !host.querySelector('[data-intake-step]'); i++) await act(async () => { await new Promise(r => setTimeout(r, 20)) })
    expect(host.querySelector('[data-intake-step]')?.dataset.intakeStep).toBe('welcome')
    expect(host.querySelector('#ptd-email')).toBeNull()

    await act(async () => { root.unmount() })
    root = createRoot(host)
    await act(async () => { root.render(<MobileOnboarding platformOverride="android" />) })
    expect(findBtn('Get started')).toBeUndefined()
    expect(host.querySelector('#ptd-email')).not.toBeNull()
  })

  it('a quiz already answered on this phone opens on "Save your plan", ready to create the account', async () => {
    const before = useStore.getState().S
    useStore.setState({ config: { ptdMode: true, brainUrl: 'https://my.ptdcoach.ai' },
      S: { ...useStore.getState().S, ptdCoach: 'marcus', coach: { ...(useStore.getState().S.coach || {}), intakeDraft: { step: 'review', answers: {}, guestDone: true } } } })
    await act(async () => { root.render(<MobileOnboarding platformOverride="ios" />) })
    expect(host.textContent).toContain('Save your plan')
    expect(host.textContent).toContain('Coach Marcus finishes your plan as soon as you start.')
    expect(host.querySelector('#ptd-name')).not.toBeNull()
    useStore.setState({ S: before })
  })

  it('iOS free trial the App Store grants: three screens, no payment due now, the reminder asked for and scheduled', async () => {
    const connectWithProvider = vi.fn(async () => {})
    useStore.setState({ connectWithProvider, config: { ptdMode: true, brainUrl: 'https://my.ptdcoach.ai' }, S: { ...useStore.getState().S, ptdCoach: 'elena' } })
    ln.perm = 'prompt'; ln.scheduled = []
    const fetchFn = vi.fn(async url => {
      if (url.endsWith('/api/auth/mobile-session')) return { ok: true, status: 200, json: async () => ({ userId: 'usr_t', email: 't@example.com', active: false, sessionToken: 'tok_t' }) }
      if (url.endsWith('/api/billing/sync-revenuecat')) return { ok: true, status: 200, json: async () => ({ active: true }) }
      return { ok: false, status: 404, json: async () => ({}) }
    })
    const monthlyPkg = { identifier: '$rc_monthly', packageType: 'MONTHLY', product: { identifier: 'ptd_coach_monthly', priceString: 'AED 369.00',
      introPrice: { price: 0, periodUnit: 'WEEK', periodNumberOfUnits: 1, cycles: 1 } } }
    const ends = new Date(Date.now() + 7 * 86400000).toISOString()
    const Purchases = {
      configure: vi.fn(async () => {}),
      logIn: vi.fn(async () => ({ customerInfo: { entitlements: { active: {} } } })),
      getOfferings: vi.fn(async () => ({ current: { monthly: monthlyPkg, availablePackages: [monthlyPkg] } })),
      checkTrialOrIntroductoryPriceEligibility: vi.fn(async () => ({ ptd_coach_monthly: { status: 2 } })),
      purchasePackage: vi.fn(async () => ({ customerInfo: { entitlements: { active: { pro: { periodType: 'TRIAL', willRenew: true, expirationDate: ends } } } } })),
      restorePurchases: vi.fn(),
    }
    await act(async () => { root.render(<MobileOnboarding platformOverride="ios" authDeps={{ fetchFn, Purchases, sleep: async () => {} }} />) })
    await pastWelcome()
    await setInput(host.querySelector('#ptd-email'), 't@example.com')
    await setInput(host.querySelector('#ptd-password'), 'secretpass123')
    await clickAndFlush(findBtn('Sign in'))

    expect(host.textContent).toContain('Try PTD AI Coach free for 7 days')
    expect(host.textContent).toContain('No payment due now. Coach Elena and your plan are ready')
    await clickAndFlush(findBtn('Continue'))
    expect(host.textContent).toContain('We will remind you before your trial ends')
    await clickAndFlush(findBtn('Continue'))
    expect(ln.perm).toBe('granted')
    expect(host.textContent).toContain('Start your 7-day free trial')
    expect(host.textContent).toContain('Free for 7 days, then AED 369.00/month')
    expect(host.textContent).toContain('automatically renews monthly')
    await clickAndFlush(findBtn('Start free trial'))
    await act(async () => { await new Promise(r => setTimeout(r, 20)) })
    expect(ln.scheduled).toHaveLength(1)
    expect(new Date(ln.scheduled[0].schedule.at).getTime()).toBe(Date.parse(ends) - 86400000)
    expect(connectWithProvider).toHaveBeenCalled()
  })

  it('iOS with an introductory offer this Apple ID cannot have: the price screen only, no trial words', async () => {
    useStore.setState({ config: { ptdMode: true, brainUrl: 'https://my.ptdcoach.ai' } })
    const fetchFn = vi.fn(async url => url.endsWith('/api/auth/mobile-session')
      ? { ok: true, status: 200, json: async () => ({ userId: 'usr_x', email: 'x@example.com', active: false, sessionToken: 'tok_x' }) }
      : { ok: false, status: 404, json: async () => ({}) })
    const monthlyPkg = { identifier: '$rc_monthly', packageType: 'MONTHLY', product: { identifier: 'ptd_coach_monthly', priceString: 'AED 369.00',
      introPrice: { price: 0, periodUnit: 'WEEK', periodNumberOfUnits: 1, cycles: 1 } } }
    const Purchases = {
      configure: vi.fn(async () => {}), logIn: vi.fn(async () => ({})),
      getOfferings: vi.fn(async () => ({ current: { monthly: monthlyPkg, availablePackages: [monthlyPkg] } })),
      checkTrialOrIntroductoryPriceEligibility: vi.fn(async () => ({ ptd_coach_monthly: { status: 1 } })),
    }
    await act(async () => { root.render(<MobileOnboarding platformOverride="ios" authDeps={{ fetchFn, Purchases, sleep: async () => {} }} />) })
    await pastWelcome()
    await setInput(host.querySelector('#ptd-email'), 'x@example.com')
    await setInput(host.querySelector('#ptd-password'), 'secretpass123')
    await clickAndFlush(findBtn('Sign in'))
    expect(host.textContent).toContain('Your PTD AI Coach membership')
    expect(host.textContent).not.toMatch(/free trial|No payment due/i)
    expect(findBtn('Subscribe')).toBeTruthy()
  })

  it('Active member with idToken signs in ONCE via direct exchange without launching Safari OIDC', async () => {
    const connectWithProvider = vi.fn(async () => {})
    const connectWithIdToken = vi.fn(async () => {})
    useStore.setState({ connectWithProvider, connectWithIdToken, config: { ptdMode: true, brainUrl: 'https://my.ptdcoach.ai' } })
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        userId: 'usr_active_2',
        email: 'milos@ptdcoach.ai',
        active: true,
        sessionToken: 'tok_act_2',
        idToken: 'eyJ.direct.token',
      }),
    }))

    await act(async () => {
      root.render(<MobileOnboarding platformOverride="ios" authDeps={{ fetchFn }} />)
    })
    await pastWelcome()
    await setInput(host.querySelector('#ptd-email'), 'milos@ptdcoach.ai')
    await setInput(host.querySelector('#ptd-password'), 'secretpass123')
    await clickAndFlush(findBtn('Sign in'))

    expect(connectWithIdToken).toHaveBeenCalledWith('https://ptdcoach.ai', 'eyJ.direct.token', expect.any(Function))
    expect(connectWithProvider).not.toHaveBeenCalled()
    expect(host.textContent).not.toContain('Your PTD AI Coach membership')
  })

  it('Active member falls back to Zone A OIDC when server omits idToken', async () => {
    const connectWithProvider = vi.fn(async () => {})
    const connectWithIdToken = vi.fn(async () => {})
    useStore.setState({ connectWithProvider, connectWithIdToken, config: { ptdMode: true, brainUrl: 'https://my.ptdcoach.ai' } })
    const fetchFn = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ userId: 'usr_active_1', email: 'webbuyer@example.com', active: true, sessionToken: 'tok_act_1' }),
    }))

    await act(async () => {
      root.render(<MobileOnboarding platformOverride="ios" authDeps={{ fetchFn }} />)
    })
    await pastWelcome()
    await setInput(host.querySelector('#ptd-email'), 'webbuyer@example.com')
    await setInput(host.querySelector('#ptd-password'), 'secretpass123')
    await clickAndFlush(findBtn('Sign in'))

    expect(connectWithIdToken).not.toHaveBeenCalled()
    expect(connectWithProvider).toHaveBeenCalledTimes(1)
    expect(host.textContent).not.toContain('Your PTD AI Coach membership')
  })

  it('disables BYOK localAsk under VITE_PTD_COACH=1 even on upgraded installs with stale BYOK coachLocal', async () => {
    useStore.setState({
      S: { unit: 'kg', coach: { consent: { agreedAt: '2026-11-01', version: 3 } }, routines: [], workouts: [] },
      coachLocal: { mode: 'byok', provider: 'openai', model: 'gpt-5' },
    })

    const { askCoach, coachVia } = await import('../lib/coach-api.js')
    expect(coachVia()).toBe('server')
    await askCoach('How should I adjust squats for knee pain?')

    expect(coachApiMocks.localAsk).not.toHaveBeenCalled()
    expect(coachApiMocks.api).toHaveBeenCalledWith('/api/coach/ask', expect.objectContaining({ method: 'POST' }))

    // Also verify setCoachLocal normalizes mode: 'byok' -> 'server' under VITE_PTD_COACH=1
    await useStore.getState().setCoachLocal({ mode: 'byok', provider: 'openai' })
    expect(useStore.getState().coachLocal.mode).toBe('server')
  })

  it('Build 77 polish: Forgot password opens reset-password, openGym strings scrub to PTD AI Coach, and Settings hides self-hoster pages while keeping Apple Health', async () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null)
    useStore.setState({ config: { ptdMode: true, brainUrl: 'https://my.ptdcoach.ai' } })

    await act(async () => {
      root.render(<MobileOnboarding platformOverride="ios" />)
    })
    await pastWelcome()

    const forgot = findBtn('Forgot password?')
    expect(forgot).toBeTruthy()
    await clickAndFlush(forgot)
    await vi.waitFor(() => {
      // app=ios: my.ptdcoach.ai shows no sign-up, checkout or price inside the iPhone app (3.1.1)
      expect(openSpy).toHaveBeenCalledWith('https://my.ptdcoach.ai/reset-password?app=ios', '_blank', 'noopener,noreferrer')
    })
    openSpy.mockRestore()

    const { t } = await import('../lib/i18n-core.js')
    expect(t('openGym syncs your workouts')).toBe('PTD AI Coach syncs your workouts')

    const { pageVisible, searchSettings } = await import('./settings-pages.js')
    const memberCtx = {
      mobile: true, ios: true, android: false, user: { id: 'u1', name: 'Sam' },
      demo: false, offline: false, synced: true, member: true,
      coach: true, mod: () => true,
    }
    for (const hidden of ['modules', 'integrations', 'api-tokens', 'network', 'garmin', 'zepp', 'themes', 'trainer']) {
      expect(pageVisible(hidden, memberCtx)).toBe(false)
    }
    expect(pageVisible('apple-health', memberCtx)).toBe(true)
    expect(searchSettings('apple health', memberCtx).some(h => h.page === 'apple-health')).toBe(true)
    expect(searchSettings('cloudflare', memberCtx)).toHaveLength(0)
    expect(searchSettings('use your subscription', memberCtx)).toHaveLength(0)
    expect(searchSettings('garmin', memberCtx)).toHaveLength(0)
    expect(searchSettings('sign out', memberCtx).some(h => h.page === 'account')).toBe(true)
  })
})
