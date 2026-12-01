// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Settings from './Settings.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

// Settings → About in the PTD build: Privacy Policy and Terms of Use open the my.ptdcoach.ai
// pages in the in-app browser, and Technical support carries app=ios on the iPhone so the site
// shows no purchase path (App Store 3.1.1). The openGym build keeps what it had.
const mocks = vi.hoisted(() => {
  const state = { S: null, MOBILE: false, platform: 'web', config: null, user: null }
  state.snapshot = () => ({
    S: state.S,
    user: state.user,
    config: state.config,
    update: mut => { const next = structuredClone(state.S); mut(next); state.S = next },
    replaceState: vi.fn(), setUser: vi.fn(), pullState: vi.fn(), pushState: vi.fn(),
    signOut: vi.fn(), signOutAll: vi.fn(), resetDemo: vi.fn(), disconnectServer: vi.fn(),
  })
  state.openInAppBrowser = vi.fn(async () => ({}))
  return state
})
vi.mock('../store/useStore.js', () => {
  const useStore = selector => selector ? selector(mocks.snapshot()) : mocks.snapshot()
  useStore.getState = mocks.snapshot
  return { useStore, DEF: { reminder: { time: '17:30' } }, hasData: () => false }
})
vi.mock('../store/useUI.js', () => {
  const snap = () => ({ toast: vi.fn(), openSheet: vi.fn() })
  const useUI = selector => selector ? selector(snap()) : snap()
  useUI.getState = snap
  return { useUI }
})
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))
vi.mock('../lib/api.js', () => ({
  api: vi.fn(), webauthnOK: () => false, passkeyLogin: vi.fn(), passkeyRegister: vi.fn(), IS_ANDROID: false,
}))
vi.mock('../lib/push.js', () => ({ pushSupported: () => false, enablePush: vi.fn(), disablePush: vi.fn(), sendTestPush: vi.fn() }))
vi.mock('../lib/wakelock.js', () => ({ wakeLockSupported: () => false }))
vi.mock('../lib/mobile.js', () => ({
  get MOBILE() { return mocks.MOBILE },
  isAndroid: () => Promise.resolve(mocks.platform === 'android'),
  shareExport: vi.fn(), syncReminder: vi.fn(),
}))
vi.mock('../lib/platform-now.js', () => ({ platformNow: () => mocks.platform }))
vi.mock('../lib/update.js', () => ({ checkForUpdate: vi.fn(async () => null), downloadAndInstall: vi.fn(), forgetDownloadedUpdate: vi.fn() }))
vi.mock('../lib/channel.js', () => ({ getChannel: () => Promise.resolve('sideload'), gymReminderBuilt: () => Promise.resolve(true) }))
vi.mock('./MobileOnboarding.jsx', () => ({ ConnectSheet: () => null }))
vi.mock('../sheets.jsx', () => ({
  starterPlanSheet: vi.fn(), confirmSheet: vi.fn(), importFromApp: vi.fn(),
  importFromHevy: vi.fn(), equipmentProfileSheet: vi.fn(), menuSheet: vi.fn(),
}))
vi.mock('../lib/ptd-mobile-auth.js', async orig => ({
  ...(await orig()),
  openInAppBrowser: (...a) => mocks.openInAppBrowser(...a),
}))

globalThis.__APP_VERSION__ ??= 'test'

let host, root
beforeEach(() => {
  mocks.S = { unit: 'kg', restSec: 90, restPauseSec: 15, sound: false, effort: 'none', gifSize: 'full', workouts: [], routines: [], exWeights: {} }
  mocks.MOBILE = false
  mocks.platform = 'web'
  mocks.config = null
  mocks.user = null
  mocks.openInAppBrowser.mockClear()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const mount = async () => {
  await act(async () => { root.render(<Settings page="about" />) })
  await act(async () => { for (let i = 0; i < 4; i++) await Promise.resolve() })
}
const row = text => [...host.querySelectorAll('.lrow')].find(r => r.textContent.includes(text))
const tap = async el => {
  expect(el).toBeTruthy()
  await act(async () => { el.click() })
}

describe('Settings → About legal links', () => {
  it('PTD iPhone app: Privacy Policy and Terms of Use open the my.ptdcoach.ai pages in the in-app browser', async () => {
    mocks.MOBILE = true
    mocks.platform = 'ios'
    mocks.config = { ptdMode: true, brainUrl: 'https://my.ptdcoach.ai' }
    mocks.user = { id: 'u1', name: 'Sam' }
    await mount()
    await tap(row('Privacy Policy'))
    await tap(row('Terms of Use'))
    expect(mocks.openInAppBrowser.mock.calls.map(c => c[0])).toEqual([
      'https://my.ptdcoach.ai/privacy',
      'https://my.ptdcoach.ai/terms',
    ])
  })

  it('PTD iPhone app: Technical support carries app=ios', async () => {
    mocks.MOBILE = true
    mocks.platform = 'ios'
    mocks.config = { ptdMode: true, brainUrl: 'https://my.ptdcoach.ai' }
    mocks.user = { id: 'u1', name: 'Sam' }
    await mount()
    await tap(row('Technical support'))
    expect(mocks.openInAppBrowser).toHaveBeenCalledWith('https://my.ptdcoach.ai/support?app=ios')
  })

  it('PTD web: Technical support stays the plain page', async () => {
    mocks.config = { ptdMode: true, brainUrl: 'https://my.ptdcoach.ai' }
    mocks.user = { id: 'u1', name: 'Sam' }
    await mount()
    await tap(row('Technical support'))
    expect(mocks.openInAppBrowser).toHaveBeenCalledWith('https://my.ptdcoach.ai/support')
  })

  it('openGym build: no PTD legal rows', async () => {
    await mount()
    expect(row('Privacy Policy')).toBeUndefined()
    expect(row('Terms of Use')).toBeUndefined()
  })
})
