// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CoachChat from './CoachChat.jsx'
import { CONSENT_VERSION } from '../lib/coach.js'
import { askCoach } from '../lib/coach-api.js'

const mocks = vi.hoisted(() => {
  const state = {
    S: null,
    pending: null,
    job: null,
    voiceOptionA: true,
    voiceSupported: true,
    ttsSupported: true,
    apiImpl: vi.fn(async () => ({ ok: true, id: 'rep_1', forwarded: true })),
    startDictation: vi.fn(async () => ({ ok: true })),
    dictations: [],
    stopDictation: vi.fn(async () => {}),
    cancelDictation: vi.fn(async () => {}),
    speakText: vi.fn(async (_t, opts) => { opts?.onEnd?.(); return { ok: true } }),
    stopSpeaking: vi.fn(async () => {}),
    nav: vi.fn(),
    toast: vi.fn(),
    refresh: vi.fn(),
    sheets: [],
  }
  state.openSheet = render => { state.sheets.push(render) }
  state.storeSnapshot = () => ({
    S: state.S,
    user: { id: 'u_member_1' },
    ready: true,
    config: { coach: { enabled: true, voiceOptionA: state.voiceOptionA }, ptdMode: state.ptdMode },
    coachLocal: null,
    update: mut => mut(state.S),
  })
  state.uiSnapshot = () => ({ toast: state.toast, openSheet: state.openSheet })
  return state
})

vi.mock('../store/useStore.js', () => {
  const useStore = selector => selector(mocks.storeSnapshot())
  useStore.getState = mocks.storeSnapshot
  return { useStore }
})
vi.mock('../store/useUI.js', () => {
  const useUI = selector => (selector ? selector(mocks.uiSnapshot()) : mocks.uiSnapshot())
  useUI.getState = mocks.uiSnapshot
  return { useUI }
})
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.nav }))
vi.mock('../lib/coach-api.js', () => ({
  useCoachStatus: () => ({ pending: mocks.pending, job: mocks.job, cap: { used: 2, limit: 10 }, loading: false, lastError: null, last: null, refresh: mocks.refresh, maxMessageLen: 2000 }),
  resolvePending: vi.fn(async () => ({})),
  refinePlan: vi.fn(async () => ({})),
  requestReview: vi.fn(async () => ({})),
  requestDebrief: vi.fn(async () => ({})),
  requestPlan: vi.fn(async () => ({})),
  askCoach: vi.fn(async () => ({})),
  cohortStats: vi.fn(async () => ({ ok: false })),
  setCohortShare: vi.fn(async () => ({ ok: true })),
  jobErrorText: () => 'err',
  JOB_ERRORS: { internal: 'err' },
  ensureAiConsent: vi.fn(async () => true),
  isDeclined: e => e?.code === 'declined',
  awaitedJob: () => null,
  settleAwaited: vi.fn(),
}))
vi.mock('../lib/coach-voice.js', () => ({
  voiceSupported: () => mocks.voiceSupported,
  ttsSupported: () => mocks.ttsSupported,
  startDictation: (...a) => mocks.startDictation(...a),
  stopDictation: (...a) => mocks.stopDictation(...a),
  cancelDictation: (...a) => mocks.cancelDictation(...a),
  speakText: (...a) => mocks.speakText(...a),
  stopSpeaking: (...a) => mocks.stopSpeaking(...a),
}))
vi.mock('../lib/api.js', () => ({
  api: (...a) => mocks.apiImpl(...a),
  IS_APPLE: false,
  IS_ANDROID: false,
  BIO: 'biometrics',
}))
vi.mock('../sheets.jsx', () => ({ startFlow: vi.fn(), confirmSheet: vi.fn() }))
vi.mock('../coach.css', () => ({}))

const baseState = () => ({
  unit: 'kg',
  lang: 'en',
  customEx: [],
  workouts: [],
  bodyweight: [],
  exWeights: {},
  dayPlan: {},
  routines: [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 3, reps: 8 }] }],
  week: { 1: ['r1'] },
  active: { id: 'act1', name: 'Push', entries: [{ id: '0025', sets: [{ w: 60, r: 8, done: false }] }] },
  coach: {
    consent: { agreedAt: '2026-11-01T00:00:00Z', version: CONSENT_VERSION },
    profile: { goal: 'muscle', experience: 'intermediate', daysPerWeek: 4, sessionMin: 60, preferredDays: [1, 2, 4, 5], equipment: [] },
    log: [],
    snapshots: [],
    chat: [
      { id: 'm_coach_1', role: 'coach', kind: 'text', text: 'Keep bench press at 3 sets of 8.', at: 1700000000000 },
    ],
    timings: [],
  },
})

let host, root, sheetHost, sheetRoot
const click = async el => {
  expect(el).toBeTruthy()
  await act(async () => { el.click() })
}

async function mount({ pending = null, voiceOptionA = true, S = baseState() } = {}) {
  mocks.S = S
  mocks.pending = pending
  mocks.job = null
  mocks.voiceOptionA = voiceOptionA
  mocks.sheets = []
  await act(async () => { root.render(<CoachChat />) })
}

async function renderLatestSheet() {
  const fn = mocks.sheets.at(-1)
  expect(fn).toBeTypeOf('function')
  const close = vi.fn(() => {
    act(() => { sheetRoot.render(null) })
  })
  await act(async () => { sheetRoot.render(fn(close)) })
  return { close }
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.clearAllMocks()
  mocks.voiceSupported = true
  mocks.ttsSupported = true
  mocks.ptdMode = undefined
  mocks.apiImpl = vi.fn(async () => ({ ok: true, id: 'rep_1', forwarded: true }))
  mocks.dictations = []
  mocks.startDictation = vi.fn(async opts => { mocks.dictations.push(opts); return { ok: true } })
  mocks.speakText = vi.fn(async (_t, opts) => { opts?.onEnd?.(); return { ok: true } })
  host = document.createElement('div')
  sheetHost = document.createElement('div')
  document.body.appendChild(host)
  document.body.appendChild(sheetHost)
  root = createRoot(host)
  sheetRoot = createRoot(sheetHost)
})

afterEach(async () => {
  await act(async () => { root.unmount(); sheetRoot.unmount() })
  host.remove()
  sheetHost.remove()
})


const rerender = async () => { await act(async () => { root.render(<CoachChat />) }) }
const talkChip = () => host.querySelector('button[aria-label="Talk to your coach"]')
const turnEnds = async (text) => {
  const d = mocks.dictations.at(-1)
  await act(async () => { d.onEnd?.({ empty: !text, cancelled: false, reason: 'silence_timeout', text }) })
}

describe('CoachChat hands-free talk', () => {
  it('offers Talk only where the phone can both listen and speak, and only with chat voice on', async () => {
    await mount()
    expect(talkChip()).toBeTruthy()
    await act(async () => { root.unmount() }); root = createRoot(host)
    mocks.ttsSupported = false
    await mount()
    expect(talkChip()).toBeNull()
    await act(async () => { root.unmount() }); root = createRoot(host)
    mocks.ttsSupported = true
    await mount({ voiceOptionA: false })
    expect(talkChip()).toBeNull()
  })

  it('listens, sends what was said, reads the answer aloud, then listens again', async () => {
    await mount()
    await click(talkChip())
    expect(mocks.startDictation).toHaveBeenCalledTimes(1)
    expect(mocks.dictations[0].endOfSpeechMs).toBeGreaterThan(0)
    expect(host.querySelector('[aria-label="Hands-free talk"]')?.textContent).toContain('Listening…')

    await turnEnds('how long should I rest between sets')
    expect(askCoach).toHaveBeenCalledWith('how long should I rest between sets')
    expect(mocks.S.coach.chat.at(-1)).toMatchObject({ role: 'user', text: 'how long should I rest between sets' })
    expect(host.querySelector('[aria-label="Hands-free talk"]')?.textContent).toContain('Coach is thinking…')

    mocks.pending = { id: 'ask_1', kind: 'ask', answer: 'Rest **90 seconds** between sets.' }
    await rerender()
    expect(mocks.speakText).toHaveBeenCalledWith('Rest **90 seconds** between sets.', expect.any(Object))
    // speakText's onEnd fired: the next turn is open.
    expect(mocks.startDictation).toHaveBeenCalledTimes(2)
  })

  it('ends on a turn with nothing said, and goes back to the composer', async () => {
    await mount()
    await click(talkChip())
    await turnEnds('')
    expect(askCoach).not.toHaveBeenCalled()
    expect(host.querySelector('[aria-label="Hands-free talk"]')).toBeNull()
    expect(host.querySelector('#coach-composer-input')).toBeTruthy()
  })

  it('End talk stops listening and speaking at once', async () => {
    await mount()
    await click(talkChip())
    await click(host.querySelector('button[aria-label="End talk"]'))
    expect(mocks.cancelDictation).toHaveBeenCalled()
    expect(mocks.stopSpeaking).toHaveBeenCalled()
    expect(host.querySelector('[aria-label="Hands-free talk"]')).toBeNull()
    // A late answer after ending is not read aloud.
    mocks.pending = { id: 'ask_2', kind: 'ask', answer: 'Late answer.' }
    await rerender()
    expect(mocks.speakText).not.toHaveBeenCalled()
  })

  it('offers Talk while a proposal waits, which is how every new member first meets the Coach', async () => {
    await mount({ pending: { id: 'p_new', kind: 'review', summary: 'Move legs to Thursday.', changes: [] } })
    expect(talkChip()).toBeTruthy()
    // The other quick asks stay for an idle Coach only.
    expect(host.querySelector('.qchip:not(.talk)')).toBeNull()
  })

  it('names the plan card’s schedule switch for VoiceOver', async () => {
    await mount({ pending: {
      id: 'p_plan', kind: 'create',
      bundle: { opengym_plan: 1, name: 'Plan', summary: 'Three days', week: { 1: ['x1'] },
        routines: [{ id: 'x1', name: 'Full body A', ex: [{ id: '0025', sets: 3, reps: 8, mode: 'reps' }] }] },
    } })
    const sw = host.querySelector('.pcard-row [role="switch"]')
    expect(sw).toBeTruthy()
    expect(sw.getAttribute('aria-label')).toBe('Use this weekly schedule')
  })

  it('never reads an answer aloud on its own outside talk mode', async () => {
    await mount()
    mocks.pending = { id: 'ask_3', kind: 'ask', answer: 'Typed question, typed answer.' }
    await rerender()
    expect(mocks.speakText).not.toHaveBeenCalled()
  })

  it('says a proposal is on screen, then keeps listening', async () => {
    await mount()
    await click(talkChip())
    await turnEnds('change my plan to three days')
    mocks.pending = {
      id: 'p_1', kind: 'review', summary: 'Move legs to Thursday.',
      changes: [{ op: 'update_routine', id: 'r1', why: 'Recovery' }],
    }
    await rerender()
    expect(mocks.speakText).toHaveBeenCalledTimes(1)
    expect(mocks.startDictation).toHaveBeenCalledTimes(2)
  })
})
