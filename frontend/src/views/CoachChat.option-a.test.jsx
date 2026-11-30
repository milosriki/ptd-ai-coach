// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CoachChat from './CoachChat.jsx'
import { CONSENT_VERSION } from '../lib/coach.js'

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
  mocks.startDictation = vi.fn(async () => ({ ok: true }))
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

describe('CoachChat Option A voice, AAA brand polish & decoupled AI reporting', () => {
  it('renders PTD AI Coach heading, BrandMark SVG (no sparkles avatar), and visible composer label', async () => {
    await mount()
    expect(host.querySelector('.chat-hdr h1')?.textContent).toBe('PTD AI Coach')
    expect(host.querySelector('.chat-av svg')).toBeTruthy()
    expect(host.querySelector('.chat-av [data-icon="sparkles"]')).toBeNull()
    const lbl = host.querySelector('label[for="coach-composer-input"]')
    expect(lbl?.textContent).toBe('Message your coach')
    expect(host.querySelector('#coach-composer-input')).toBeTruthy()
  })

  it('swaps trailing Mic/Send slot and keeps text input usable when mic permission is denied', async () => {
    mocks.startDictation = vi.fn(async ({ onError }) => {
      onError?.({ code: 'permission_denied', message: 'Microphone access is off.' })
      return { ok: false, code: 'permission_denied' }
    })
    await mount()

    const micBtn = host.querySelector('button[aria-label="Dictate message"]')
    expect(micBtn).toBeTruthy()
    await click(micBtn)

    // Non-blocking inline Settings banner appears while textarea remains enabled.
    expect(host.querySelector('.voice-banner')?.textContent).toContain('Settings')
    const ta = host.querySelector('#coach-composer-input')
    expect(ta.disabled).toBe(false)
  })

  it('keeps AI Report active on PlanCard and AdaptProposal even when voiceOptionA is false', async () => {
    const planPending = {
      id: 'p_plan_1',
      kind: 'create',
      bundle: {
        opengym_plan: 1,
        name: 'Strength Plan',
        summary: '4-day upper/lower split',
        week: { 1: ['x1'] },
        routines: [{ id: 'x1', name: 'Upper A', emoji: '💪', ex: [{ id: '0025', sets: 3, reps: 8, mode: 'reps' }] }],
      },
    }
    await mount({ pending: planPending, voiceOptionA: false })

    // Voice controls hidden when voiceOptionA=false
    expect(host.querySelector('button[aria-label="Dictate message"]')).toBeNull()
    expect(host.querySelector('button[aria-label="Listen to reply"]')).toBeNull()

    // Overflow '...' button is STILL rendered on PlanCard and coach bubbles!
    const moreBtns = host.querySelectorAll('button[aria-label="More reply actions"]')
    expect(moreBtns.length).toBeGreaterThanOrEqual(3) // welcome + m_coach_1 + PlanCard

    // AdaptProposal also exposes overflow '...' button with voiceOptionA=false
    const adaptPending = {
      id: 'p_adapt_1',
      kind: 'adapt',
      activeId: 'act1',
      summary: 'Swap to dumbbell bench press',
      changes: [{ id: 'c1', type: 'swap', exId: '0025', to: '0026', why: 'Bench is busy' }],
    }
    await mount({ pending: adaptPending, voiceOptionA: false })
    expect(host.querySelector('.adapt-card')).toBeTruthy()
    expect(host.querySelectorAll('button[aria-label="More reply actions"]').length).toBeGreaterThanOrEqual(3)
  })

  it('submits Report AI response, persists m.flagged=true, shows Flagged badge & toast, and preserves selection on error', async () => {
    await mount({ voiceOptionA: false })
    const moreBtns = [...host.querySelectorAll('button[aria-label="More reply actions"]')]
    const msgMoreBtn = moreBtns[1] // second coach output is m_coach_1
    msgMoreBtn.focus()
    await click(msgMoreBtn)

    // Overflow sheet opens with Copy reply & Report AI response
    await renderLatestSheet()
    const reportRow = [...sheetHost.querySelectorAll('button')].find(b => b.textContent.includes('Report AI response'))
    expect(reportRow).toBeTruthy()
    await click(reportRow)

    // Report sheet opens; test error preservation first
    mocks.apiImpl.mockRejectedValueOnce(new Error('Network offline'))
    await renderLatestSheet()

    const unsafeBtn = [...sheetHost.querySelectorAll('[role="radio"]')].find(b => b.textContent.includes('Unsafe advice'))
    await click(unsafeBtn)
    const noteEl = sheetHost.querySelector('#report-coach-note')
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(noteEl, 'Too heavy for injury')
      noteEl.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const submitBtn = [...sheetHost.querySelectorAll('button[type="submit"]')][0]
    await click(submitBtn)

    // Error shown, sheet stayed open, selection & note preserved!
    expect(sheetHost.querySelector('[role="alert"]')?.textContent).toContain('Network offline')
    expect(unsafeBtn.getAttribute('aria-checked')).toBe('true')
    expect(sheetHost.querySelector('#report-coach-note').value).toBe('Too heavy for injury')

    // Retry succeeds -> POSTs /api/coach/report, sets m.flagged = true, shows Flagged badge & toast!
    await click(submitBtn)
    expect(mocks.apiImpl).toHaveBeenLastCalledWith('/api/coach/report', expect.objectContaining({ method: 'POST' }))
    const sentBody = JSON.parse(mocks.apiImpl.mock.calls.at(-1)[1].body)
    expect(sentBody).toMatchObject({ messageId: 'm_coach_1', reason: 'unsafe', note: 'Too heavy for injury' })
    expect(mocks.S.coach.chat[0].flagged).toBe(true)
    expect(mocks.toast).toHaveBeenCalledWith('Flagged for review')

    // Re-render to verify quiet 'Flagged' badge appears on the message
    await act(async () => { root.render(<CoachChat />) })
    expect(host.querySelector('.coach-flagged')?.textContent).toBe('Flagged')
  })

  it('closes Report sheet on Escape and stops TTS/STT on unmount', async () => {
    await mount({ voiceOptionA: true })
    const moreBtns = [...host.querySelectorAll('button[aria-label="More reply actions"]')]
    moreBtns[1].focus()
    await click(moreBtns[1])
    await renderLatestSheet()
    const reportRow = [...sheetHost.querySelectorAll('button')].find(b => b.textContent.includes('Report AI response'))
    await click(reportRow)
    const { close } = await renderLatestSheet()

    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(close).toHaveBeenCalled()

    await act(async () => { root.unmount() })
    expect(mocks.stopSpeaking).toHaveBeenCalled()
    expect(mocks.cancelDictation).toHaveBeenCalled()
    // Recreate root for afterEach cleanup safety
    root = createRoot(host)
  })
})

// A member picks one of four coach personas (lib/ptd-coaches.js, S.ptdCoach); the chat is with
// that coach, so its header carries the name. Outside the members build it stays the product name.
describe('CoachChat header names the coach a member chose', () => {
  const heading = () => host.querySelector('.chat-hdr h1')?.textContent

  it('stays PTD AI Coach outside the members build, whatever the profile holds', async () => {
    await mount({ S: { ...baseState(), ptdCoach: 'marcus' } })
    expect(heading()).toBe('PTD AI Coach')
  })

  it('is the chosen coach for a member', async () => {
    mocks.ptdMode = true
    await mount({ S: { ...baseState(), ptdCoach: 'marcus' } })
    expect(heading()).toBe('Coach Marcus')
    expect(host.querySelector('.chat-hdr').textContent).not.toContain('PTD AI Coach')
  })

  it('is the default coach for a member who has not picked one, or whose pick is unknown', async () => {
    mocks.ptdMode = true
    await mount()
    expect(heading()).toBe('Coach Maya')
    await mount({ S: { ...baseState(), ptdCoach: 'nobody' } })
    expect(heading()).toBe('Coach Maya')
  })

  // App Store review: a persona's name alone does not say the replies are written by AI.
  it('says the member’s coach is an AI, quietly, beside the name', async () => {
    mocks.ptdMode = true
    await mount()
    const label = host.querySelector('.chat-hdr .chat-ai')
    expect(label?.textContent).toBe('AI Coach')
    expect(heading()).toBe('Coach Maya')
    expect(host.querySelector('.chat-hdr .chat-name').textContent).toBe('Coach MayaAI Coach')
  })

  it('adds no AI label outside the members build, where the name already says it', async () => {
    await mount()
    expect(host.querySelector('.chat-hdr .chat-ai')).toBeNull()
  })
})
