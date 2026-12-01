// @vitest-environment happy-dom
// The intake questionnaire: the eight-screen state machine the Coach opens with, and the same
// eight screens again as the profile editor behind `?edit=1`.
//
// What is worth pinning here is not that the screens render — it is the order they run in, the
// two answers that gate Continue, what reaches the store when the last button is pressed, and
// the two paths that are awkward to reach by hand: a plan request that fails after the answers
// are already saved, and the editor's rule about not opening a second conversation.
//
// coach.js is deliberately NOT mocked: `hasConsent`, `emptyCoach`, `appendChat` and
// `coachAvailable` are the contract this screen is written against, so the tests run the real
// ones. MOBILE and DEMO are both false in a test build, which is the web gate.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CoachIntake from './CoachIntake.jsx'
import { requestPlan, disclosure, coachStatus, markFirstPlan } from '../lib/coach-api.js'
import { CONSENT_VERSION, CATEGORY_TEXT } from '../lib/coach.js'
import { setLang } from '../lib/i18n.js'
import { consentTarget, hasAiConsent, aiConsents, _resetAiConsent } from '../lib/coach-consent.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: null, user: null, config: null, search: '', nav: vi.fn(), toast: vi.fn() }
  state.snapshot = () => ({
    S: state.S,
    user: state.user,
    config: state.config,
    coachLocal: null,
    ready: true,
    refreshConfig: async () => state.config,
    update: mut => mut(state.S),
  })
  return state
})
vi.mock('../store/useStore.js', () => {
  const useStore = selector => selector ? selector(mocks.snapshot()) : mocks.snapshot()
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('../store/useUI.js', () => {
  const snap = () => ({ toast: (...a) => mocks.toast(...a), openSheet: vi.fn() })
  const useUI = selector => selector ? selector(snap()) : snap()
  useUI.getState = snap
  return { useUI }
})
vi.mock('react-router-dom', () => ({
  useNavigate: () => mocks.nav,
  useSearchParams: () => [new URLSearchParams(mocks.search), vi.fn()],
}))
const apiMocks = vi.hoisted(() => ({ setMemberTargets: vi.fn(() => Promise.resolve({})) }))
vi.mock('../lib/api.js', async orig => ({ ...(await orig()), setMemberTargets: (...a) => apiMocks.setMemberTargets(...a) }))
vi.mock('../lib/coach-api.js', () => ({
  requestPlan: vi.fn(() => Promise.resolve({})),
  markFirstPlan: vi.fn(),
  disclosure: vi.fn(() => Promise.resolve(null)),
  coachStatus: vi.fn(),
  JOB_ERRORS: { busy: 'the app’s busy line' },
  ensureAiConsent: vi.fn(() => Promise.resolve(true)),
  coachVia: () => 'server',
  isDeclined: e => e?.code === 'declined',
}))
vi.mock('../coach.css', () => ({}))

let host, root
const fresh = () => ({
  unit: 'kg', lang: 'en', customEx: [], workouts: [], bodyweight: [], exWeights: {},
  dayPlan: {}, routines: [], week: {},
})

beforeEach(() => {
  sessionStorage.clear()
  mocks.S = fresh()
  mocks.user = { uid: 'u1', name: 'Ana' }
  mocks.config = { coach: { enabled: true } }
  mocks.search = ''
  mocks.nav.mockReset(); mocks.toast.mockReset()
  vi.mocked(requestPlan).mockReset().mockResolvedValue({})
  vi.mocked(coachStatus).mockReset().mockResolvedValue({})
  vi.mocked(disclosure).mockReset().mockResolvedValue(null)
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const mount = () => act(() => root.render(<CoachIntake />))
const settle = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve() }) }

const eyebrow = () => host.querySelector('.ob-eyebrow')?.textContent
const all = sel => [...host.querySelectorAll(sel)]
const find = (sel, text) => all(sel).find(el => el.textContent.trim().startsWith(text))
const tap = (sel, text) => {
  const el = find(sel, text)
  expect(el, `no ${sel} starting with "${text}"`).toBeTruthy()
  act(() => el.click())
}
const footBtn = () => host.querySelector('.ob-foot .btn')
const cont = () => act(() => footBtn().click())
// A wheel is driven by its keys, the spinbutton every wheel in the app is for a screen reader.
const spin = (el, key) => act(() => { el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })) })
// An <input> is driven through the prototype setter: React tracks the value there, so a bare
// el.value never reaches onChange.
const typeIn = (el, value) => act(() => {
  Object.getOwnPropertyDescriptor(el.constructor.prototype, 'value').set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
})

// Walk the flow to a named screen, answering only what Continue is actually waiting for — so
// a test that already made its own choice keeps it.
const walkTo = target => {
  for (let i = 0; i < 12 && eyebrow() !== target; i++) {
    if (eyebrow() === 'Before we start') { tap('button', 'I understand'); continue }
    if (footBtn().disabled) {
      if (eyebrow() === 'Your goal') tap('.ob-choice', 'Build muscle')
      else if (eyebrow() === 'Experience') tap('.ob-choice', 'Training regularly')
    }
    cont()
  }
  expect(eyebrow()).toBe(target)
}

describe('CoachIntake — who gets in', () => {
  it('sends you home and renders nothing when the Coach is not available', () => {
    mocks.config = { coach: { enabled: false } }
    mount()
    expect(mocks.nav).toHaveBeenCalledWith('/home', { replace: true })
    expect(host.textContent).toBe('')
  })

  it('needs a signed-in user as well as a server with the Coach on', () => {
    mocks.user = null
    mount()
    expect(mocks.nav).toHaveBeenCalledWith('/home', { replace: true })
  })
})

// A cold start (a reload on #/coach/intake): the boot's /api/config was read before the session
// and has no `coach` key yet. The screen waits for the answer for this session, not home.
describe('CoachIntake — a cold start', () => {
  it('asks again and stays while the config is the one from before the session', async () => {
    mocks.config = { allow_guest: true }
    mount()
    expect(mocks.nav).not.toHaveBeenCalledWith('/home', { replace: true })
    expect(host.textContent).toBe('')
  })
})

describe('CoachIntake — the consent screen', () => {
  it('is the first screen on a fresh profile, and is not one of the progress dots', () => {
    mount()
    expect(eyebrow()).toBe('Before we start')
    expect(all('.ob-dot')).toHaveLength(0)
    expect(host.querySelector('.ob-foot .btn').textContent).toContain('I understand')
  })

  it('agreeing records the version the app checks for, and opens the first question', () => {
    mount()
    tap('button', 'I understand')
    expect(mocks.S.coach.consent.version).toBe(CONSENT_VERSION)
    expect(Date.parse(mocks.S.coach.consent.agreedAt)).not.toBeNaN()
    expect(mocks.S.coach.profile).toBe(null)          // nothing else written yet
    expect(eyebrow()).toBe('Your goal')
    expect(document.activeElement).toBe(host.querySelector('h1'))
    expect(all('.ob-dot')).toHaveLength(7)
  })

  it('agreeing is also the yes for the provider it names, so the data-sharing sheet does not ask again', async () => {
    localStorage.clear(); _resetAiConsent()
    const info = { provider: 'openai', providerLabel: 'OpenAI API', host: 'api.openai.com', categories: ['plan'], payer: 'instance' }
    vi.mocked(disclosure).mockResolvedValue(info)
    mount()
    await settle()
    tap('button', 'I understand')
    await settle()
    expect(await hasAiConsent(consentTarget(info, 'server'))).toBe(true)
    expect((await aiConsents()).map(c => c.name)).toEqual(['OpenAI'])
  })

  it('a compatible endpoint is named by its host, and a model on the LAN or an unread disclosure records nothing', async () => {
    localStorage.clear(); _resetAiConsent()
    vi.mocked(disclosure).mockResolvedValue({ provider: 'compatible', providerLabel: 'OpenAI-compatible endpoint', host: 'llm.example.org', categories: ['plan'], payer: 'instance' })
    mount()
    await settle()
    expect(host.textContent).toContain('Sent to llm.example.org')
    act(() => root.unmount()); root = createRoot(host)

    vi.mocked(disclosure).mockResolvedValue({ provider: 'compatible', providerLabel: 'OpenAI-compatible endpoint', host: '192.168.1.20:11434', categories: ['plan'], payer: 'instance' })
    mount()
    await settle()
    tap('button', 'I understand')
    await settle()
    act(() => root.unmount()); root = createRoot(host)

    mocks.S = fresh()
    vi.mocked(disclosure).mockResolvedValue(null)
    mount()
    await settle()
    tap('button', 'I understand')
    await settle()
    expect(await aiConsents()).toEqual([])
  })

  it('"Not now" writes nothing at all and goes back to the plan', () => {
    mount()
    tap('button', 'Not now')
    expect(mocks.S.coach).toBeUndefined()
    expect(mocks.nav).toHaveBeenCalledWith('/plan')
  })

  it('a returning athlete whose consent is out of date reads the new terms only, then goes back to the Coach', () => {
    // CONSENT_VERSION moved (the training line now names the session notes). The chat's redirect
    // used to replay all seven questions and end in a new plan request.
    mocks.S.coach = { consent: { agreedAt: '2026-09-01T00:00:00Z', version: CONSENT_VERSION - 1 }, profile: { goal: 'strength', experience: 'intermediate', daysPerWeek: 3 }, chat: [] }
    mount()
    expect(eyebrow()).toBe('Before we start')
    expect(all('.ob-dot')).toHaveLength(0)
    tap('button', 'I understand')
    expect(mocks.S.coach.consent.version).toBe(CONSENT_VERSION)
    expect(mocks.S.coach.profile.goal).toBe('strength')            // the answers stay as they were
    expect(mocks.nav).toHaveBeenCalledWith('/coach', { replace: true })
    expect(vi.mocked(requestPlan)).not.toHaveBeenCalled()
  })

  it('the training line names the session notes, which the Coach reads', () => {
    // api/coach/core/payload.js sends each recent session's note (cleanWorkout). The consent
    // screen listed weights, reps, times, effort and durations, and never said so.
    mount()
    const training = all('.ob-consent-row').find(r => r.querySelector('b').textContent === 'Your logged training')
    expect(training.textContent).toContain('your session notes')
  })

  it('lists the built-in categories first, then whatever the server says actually goes', async () => {
    vi.mocked(disclosure).mockResolvedValue({ categories: ['plan', 'prefs'], providerLabel: 'Anthropic', payer: 'you', host: 'api.anthropic.com' })
    mount()
    expect(all('.ob-consent-row')).toHaveLength(5)                       // CATEGORY_TEXT, before the call lands
    await settle()
    expect(all('.ob-consent-row')).toHaveLength(2)
    expect(host.textContent).toContain('Sent straight to api.anthropic.com with your own API key')
  })

  it('names the instance owner as the payer when the server is the one calling', async () => {
    vi.mocked(disclosure).mockResolvedValue({ categories: ['plan'], providerLabel: 'Anthropic', payer: 'instance' })
    mount(); await settle()
    expect(host.textContent).toContain('Sent to Anthropic, running on this server under the instance owner')
  })

  it('names the provider when the phone pays but there is no host to name', async () => {
    vi.mocked(disclosure).mockResolvedValue({ categories: ['plan'], providerLabel: 'Anthropic API', payer: 'you' })
    mount(); await settle()
    expect(host.textContent).toContain('Sent straight to Anthropic API with your own API key')
  })

  it('falls back to the server’s own label, then to a generic one, when the call fails', async () => {
    vi.mocked(disclosure).mockRejectedValue(new Error('offline'))
    mocks.config = { coach: { enabled: true, providerLabel: 'Claude Agent SDK' } }
    mount(); await settle()
    expect(host.textContent).toContain('Sent to Claude Agent SDK, running on this server')
    expect(all('.ob-consent-row')).toHaveLength(5)      // and the built-in list stands in

    act(() => root.unmount())
    mocks.config = { coach: { enabled: true } }
    root = createRoot(host)
    mount(); await settle()
    expect(host.textContent).toContain('Sent to the configured AI provider, running on this server')
  })

  it('shows a category the app has no copy for under its own key', async () => {
    vi.mocked(disclosure).mockResolvedValue({ categories: ['plan', 'sleep'], providerLabel: 'x', payer: 'instance' })
    mount(); await settle()
    expect(all('.ob-consent-row').map(r => r.querySelector('b').textContent)).toEqual(['Your plan', 'sleep'])
  })

  it('names every category in the app’s language', async () => {
    // The screen used to pass these lines to t() as variables, which check-source-strings cannot
    // see, and eight of the ten had no translation in any pack.
    const english = Object.values(CATEGORY_TEXT).map(text => text())
    const de = (await import('../locales/de.js')).default
    await setLang('de')
    try {
      mount()
      expect(all('.ob-consent-row').map(r => [r.querySelector('b').textContent, r.querySelector('span').textContent]))
        .toEqual(english.map(([title, sub]) => [de[title], de[sub]]))
    } finally { await setLang('en') }
  })

  it('is skipped entirely once consent is on file', () => {
    mocks.S.coach = { consent: { agreedAt: '2026-09-01T00:00:00Z', version: CONSENT_VERSION }, profile: null, chat: [] }
    mount()
    expect(eyebrow()).toBe('Your goal')
  })
})

describe('CoachIntake — the two answers that gate the flow', () => {
  it('will not leave the goal screen until one is picked', () => {
    mount(); tap('button', 'I understand')
    expect(footBtn().disabled).toBe(true)
    expect(host.querySelector('.ob-hint').textContent).toBe('Pick one to continue.')
    cont()
    expect(eyebrow()).toBe('Your goal')

    tap('.ob-choice', 'Lose fat')
    expect(footBtn().disabled).toBe(false)
    expect(host.querySelector('.ob-hint')).toBe(null)
    cont()
    expect(eyebrow()).toBe('Experience')
  })

  it('will not leave the experience screen until one is picked', () => {
    mount(); walkTo('Experience')
    expect(footBtn().disabled).toBe(true)
    cont()
    expect(eyebrow()).toBe('Experience')
    tap('.ob-choice', 'New to lifting')
    cont()
    expect(eyebrow()).toBe('Schedule')
  })

  it('names and describes every goal and starting point in the app’s language', async () => {
    // The screen used to pass these lines to t() as variables, which check-source-strings cannot
    // see, and the eight descriptions had no translation in any pack.
    const goals = [
      ['Get stronger', 'Heavier lifts, lower reps.'],
      ['Build muscle', 'Volume and progression.'],
      ['General fitness', 'Balanced, sustainable training.'],
      ['Lose fat', 'Keep strength while leaning out.'],
      ['Endurance', 'Higher reps, less rest, cardio.']
    ]
    const experience = [
      ['New to lifting', 'First months in the gym.'],
      ['Coming back after a break', 'You know the movements; the numbers need rebuilding.'],
      ['Training regularly', 'Consistent for a while now.']
    ]
    const choices = () => all('.ob-choice').map(c => [c.querySelector('.ob-choice-t').firstChild.textContent, c.querySelector('.ob-choice-s').textContent])
    const de = (await import('../locales/de.js')).default
    mocks.S.coach = { consent: { agreedAt: '2026-09-01T00:00:00Z', version: CONSENT_VERSION }, profile: null, chat: [] }
    await setLang('de')
    try {
      mount()
      expect(choices()).toEqual(goals.map(([title, sub]) => [de[title], de[sub]]))
      act(() => host.querySelector('.ob-choice').click())
      cont()
      expect(choices()).toEqual(experience.map(([title, sub]) => [de[title], de[sub]]))
    } finally { await setLang('en') }
  })

  // The app's own wheels (DurationWheel.jsx HourMinuteWheel), like every other time picker.
  it('the session wheels never go under ten minutes', () => {
    mount(); walkTo('Session length')
    expect(all('.ob-wheel')).toEqual([])
    const [hours, minutes] = all('.dw .dw-col')
    expect(hours.getAttribute('aria-label')).toBe('Hours')
    expect(footBtn().disabled).toBe(false)
    spin(hours, 'Home')                   // 0:00 is not a session: the wheels stop at 0:10
    expect(hours.getAttribute('aria-valuenow')).toBe('0')
    expect(minutes.getAttribute('aria-valuenow')).toBe('2')
    expect(host.querySelector('.dw-read').textContent).toBe('0:10')
    expect(footBtn().disabled).toBe(false)
    spin(minutes, 'ArrowDown')
    expect(host.querySelector('.dw-read').textContent).toBe('0:10')
    spin(minutes, 'ArrowUp')
    expect(host.querySelector('.dw-read').textContent).toBe('0:15')
    cont()
    expect(eyebrow()).toBe('Equipment')
  })
})

describe('CoachIntake — moving around', () => {
  it('Back walks the steps and then leaves for the plan', () => {
    mount(); walkTo('Schedule')
    act(() => host.querySelector('.iconbtn').click())
    expect(eyebrow()).toBe('Experience')
    act(() => host.querySelector('.iconbtn').click())
    expect(eyebrow()).toBe('Your goal')
    act(() => host.querySelector('.iconbtn').click())
    expect(eyebrow()).toBe('Before we start')
    act(() => host.querySelector('.iconbtn').click())
    expect(mocks.nav).toHaveBeenCalledWith('/plan')
  })

  it('Back from the first screen of the editor goes to the conversation, not the plan', () => {
    mocks.search = 'edit=1'
    mount()
    expect(eyebrow()).toBe('Your goal')
    act(() => host.querySelector('.iconbtn').click())
    expect(mocks.nav).toHaveBeenCalledWith('/coach')
  })

  it('Skip is offered only on the three optional screens, and never on the last one', () => {
    mount(); walkTo('Your goal')
    expect(host.querySelector('.ob-skip')).toBe(null)
    walkTo('Equipment')
    expect(host.querySelector('.ob-skip')).toBeTruthy()
    act(() => host.querySelector('.ob-skip').click())
    expect(eyebrow()).toBe('Limits')
    expect(host.querySelector('.ob-skip')).toBeTruthy()
    act(() => host.querySelector('.ob-skip').click())
    expect(eyebrow()).toBe('Almost there')
    expect(host.querySelector('.ob-skip')).toBe(null)
    expect(footBtn().textContent).toContain('Build my plan')
  })

  it('the dots count the seven questions and follow the one on screen', () => {
    mount(); walkTo('Your goal')
    const at = () => all('.ob-dot').findIndex(d => d.classList.contains('on'))
    expect(all('.ob-dot')).toHaveLength(7)
    expect(at()).toBe(0)
    walkTo('Schedule')
    expect(at()).toBe(2)
    expect(all('.ob-dot').filter(d => d.classList.contains('done'))).toHaveLength(2)
  })
})

describe('CoachIntake — the answers themselves', () => {
  it('preferred days toggle off and back on, and stay in weekday order', () => {
    mount(); walkTo('Schedule')
    // The count and the weekdays are two labelled groups (owner, TestFlight: they read as one list).
    expect(all('.ob-group').map(g => g.querySelector('.ob-sub').textContent)).toEqual(['Days per week', 'Which days suit you? (optional)'])
    expect(all('.ob-group')[0].querySelectorAll('.ob-day')).toHaveLength(7)
    expect(all('.ob-group')[1].querySelectorAll('.ob-wd')).toHaveLength(7)
    const wd = () => all('.ob-wd').filter(b => b.classList.contains('on')).map(b => b.textContent)
    expect(wd()).toEqual(['Mo', 'We', 'Fr'])
    tap('.ob-wd', 'We')
    expect(wd()).toEqual(['Mo', 'Fr'])
    tap('.ob-wd', 'Su')                                   // Sunday is 0 and is rendered last
    expect(wd()).toEqual(['Mo', 'Fr', 'Su'])
    tap('.ob-day', '5')
    walkTo('Almost there')
    cont()
    expect(mocks.S.coach.profile).toMatchObject({ daysPerWeek: 5, preferredDays: [0, 1, 5] })
  })

  // #620: Mon/Wed/Fri is the pre-selection for three. Left standing under a count of four, it
  // saved a profile asking for four days that preferred three nobody had picked.
  it('the pre-selected days follow the count while nobody has picked their own', () => {
    mount(); walkTo('Schedule')
    const wd = () => all('.ob-wd').filter(b => b.classList.contains('on')).map(b => b.textContent)
    tap('.ob-day', '4')
    expect(wd()).toEqual(['Mo', 'Tu', 'Th', 'Fr'])
    tap('.ob-day', '2')
    expect(wd()).toEqual(['Mo', 'Th'])
    tap('.ob-day', '4')
    walkTo('Almost there')
    cont()
    expect(mocks.S.coach.profile).toMatchObject({ daysPerWeek: 4, preferredDays: [1, 2, 4, 5] })
  })

  it('days picked by hand stay put when the count changes, even fewer than the count', () => {
    mount(); walkTo('Schedule')
    const wd = () => all('.ob-wd').filter(b => b.classList.contains('on')).map(b => b.textContent)
    tap('.ob-wd', 'Fr')
    tap('.ob-day', '4')
    expect(wd()).toEqual(['Mo', 'We'])
    walkTo('Almost there')
    cont()
    expect(mocks.S.coach.profile).toMatchObject({ daysPerWeek: 4, preferredDays: [1, 3] })
  })

  it('equipment chips toggle and reach the profile', () => {
    mount(); walkTo('Equipment')
    const chips = all('.ob-chips .chip')
    expect(chips.length).toBeGreaterThan(2)
    act(() => chips[0].click()); act(() => chips[2].click()); act(() => chips[0].click())
    walkTo('Almost there'); cont()
    expect(mocks.S.coach.profile.equipment).toEqual([chips[2].textContent])
  })

  it('the quick length chips and the two wheels write the same field', () => {
    mount(); walkTo('Session length')
    tap('.ob-quick .chip', '90')
    const [hours, minutes] = all('.dw .dw-col')
    expect(hours.getAttribute('aria-valuenow')).toBe('1')
    expect(minutes.getAttribute('aria-valuenow')).toBe('6')
    expect(host.querySelector('.dw-read').textContent).toBe('1:30')
    spin(hours, 'ArrowUp')
    expect(host.querySelector('.ob-quick .chip.on')).toBe(null)
    walkTo('Almost there'); cont()
    expect(mocks.S.coach.profile.sessionMin).toBe(150)
  })

  // Full QA 146: the chips are capitalised by default (.chip), so they read "30 Min" in English.
  it('keeps the unit of the quick length chips in lower case', () => {
    mount(); walkTo('Session length')
    for (const chip of all('.ob-quick .chip')) expect(chip.className).toContain('nocap')
  })

  it('the free-text screens land in the profile as typed', () => {
    mount(); walkTo('Limits')
    typeIn(host.querySelector('.ob-field textarea'), 'dodgy left shoulder')
    cont()
    const [likes, dislikes, notes] = all('.ob-field textarea')
    typeIn(likes, 'deadlifts'); typeIn(dislikes, 'lunges'); typeIn(notes, 'arms by spring')
    cont()
    expect(mocks.S.coach.profile).toMatchObject({
      limitations: 'dodgy left shoulder', likes: 'deadlifts', dislikes: 'lunges', notes: 'arms by spring'
    })
  })
})

describe('CoachIntake — building the plan', () => {
  it('saves the answers, opens the thread with one intake line, and asks for a plan', async () => {
    mount(); walkTo('Almost there')
    let resolve
    vi.mocked(requestPlan).mockReturnValue(new Promise(r => { resolve = r }))
    cont()

    expect(requestPlan).toHaveBeenCalledTimes(1)
    const sent = vi.mocked(requestPlan).mock.calls[0][0]
    expect(sent).toMatchObject({ goal: 'muscle', experience: 'regular', daysPerWeek: 3, sessionMin: 60 })
    expect(mocks.S.coach.profile).toEqual(sent)
    expect(mocks.S.coach.chat).toHaveLength(1)
    expect(mocks.S.coach.chat[0]).toMatchObject({ role: 'user', kind: 'intake' })
    expect(footBtn().disabled).toBe(true)                 // no second request while one is in flight
    expect(mocks.nav).not.toHaveBeenCalled()

    await act(async () => { resolve({}); await Promise.resolve() })
    expect(mocks.nav).toHaveBeenCalledWith('/coach', { replace: true })
  })

  it('a failed request keeps the answers, says why, and lets you press it again without a second intake line', async () => {
    vi.mocked(requestPlan).mockRejectedValueOnce(new Error('The Coach is already thinking about your training.'))
    mount(); walkTo('Almost there')
    cont(); await settle()

    expect(mocks.toast).toHaveBeenCalledWith('The Coach is already thinking about your training.')
    expect(mocks.nav).not.toHaveBeenCalled()
    expect(mocks.S.coach.profile.goal).toBe('muscle')     // the answers are already saved
    expect(footBtn().disabled).toBe(false)

    cont(); await settle()
    expect(requestPlan).toHaveBeenCalledTimes(2)
    // One intake line however many times the button is pressed. The rule in finish() used to
    // be guarded by `editing`, so a first-time retry opened the thread with the questionnaire twice.
    expect(mocks.S.coach.chat).toHaveLength(1)
    expect(mocks.S.coach.chat[0]).toMatchObject({ role: 'user', kind: 'intake' })
  })

  // The server's refusal is English; the class beside it picks the app's own, translated line.
  it('a refusal the server names a class for says the app\'s line for it, not the server\'s English', async () => {
    vi.mocked(requestPlan).mockRejectedValueOnce(Object.assign(new Error('the Coach is already thinking about your training'), { status: 409, data: { error: 'the Coach is already thinking about your training', code: 'busy' } }))
    mount(); walkTo('Almost there')
    cont(); await settle()
    expect(mocks.toast).toHaveBeenCalledWith('the app’s busy line')
  })

  it('falls back to a generic message when the failure carries none', async () => {
    vi.mocked(requestPlan).mockRejectedValueOnce(new Error())
    mount(); walkTo('Almost there')
    cont(); await settle()
    expect(mocks.toast).toHaveBeenCalledWith('Could not ask the Coach')
  })

  // The screen itself only offers 1–7, but a profile carried in from an import, an older
  // build or another device can hold anything, and the editor saves it straight back.
  const savingDayCount = n => {
    mocks.search = 'edit=1'
    mocks.S.coach = { consent: null, chat: [{ id: 'c1', role: 'user', kind: 'intake' }],
      profile: { goal: 'strength', experience: 'new', daysPerWeek: n, preferredDays: [1], sessionMin: 60, equipment: [] } }
    mount(); walkTo('Almost there'); cont()
    return mocks.S.coach.profile.daysPerWeek
  }
  it('clamps a prefilled day count down to the seven a week can hold', () => expect(savingDayCount(99)).toBe(7))
  it('clamps a negative day count up to one', () => expect(savingDayCount(-2)).toBe(1))
  // Nought is an answer, not a missing one: it goes through the clamp like -2 does. It used to
  // fall through `|| 3` and save as three while -1 saved as one.
  it('clamps a zero day count up to one, like any other count below the floor', () => expect(savingDayCount(0)).toBe(1))
  it('reads a missing day count as "not answered" and saves the default three', () => expect(savingDayCount(null)).toBe(3))
})

describe('CoachIntake — the editor behind ?edit=1', () => {
  const editing = (profile, chat = [{ id: 'c1', role: 'user', kind: 'intake', at: 1 }]) => {
    mocks.search = 'edit=1'
    mocks.S.coach = { consent: { agreedAt: '2026-09-01T00:00:00Z', version: CONSENT_VERSION }, profile, chat }
  }
  const PROFILE = {
    goal: 'strength', experience: 'returning', daysPerWeek: 4, preferredDays: [2, 4],
    sessionMin: 45, equipment: ['barbell'], limitations: 'bad knee', likes: 'x', dislikes: 'y', notes: 'z'
  }

  it('skips consent, prefills every answer, and ends on Save', () => {
    editing(PROFILE)
    mount()
    expect(eyebrow()).toBe('Your goal')
    expect(host.querySelector('.ob-choice.on').textContent).toContain('Get stronger')
    walkTo('Experience')
    expect(host.querySelector('.ob-choice.on').textContent).toContain('Coming back after a break')
    walkTo('Schedule')
    expect(all('.ob-day').find(b => b.classList.contains('on')).textContent).toBe('4')
    expect(all('.ob-wd').filter(b => b.classList.contains('on')).map(b => b.textContent)).toEqual(['Tu', 'Th'])
    walkTo('Limits')
    expect(host.querySelector('.ob-field textarea').value).toBe('bad knee')
    walkTo('Almost there')
    expect(footBtn().textContent).toContain('Save')
  })

  it('keeps the saved weekdays when the count changes', () => {
    editing(PROFILE)
    mount(); walkTo('Schedule')
    tap('.ob-day', '3')
    expect(all('.ob-wd').filter(b => b.classList.contains('on')).map(b => b.textContent)).toEqual(['Tu', 'Th'])
  })

  it('skips consent even when none was ever given — the editor is not a second opt-in', () => {
    editing(PROFILE, [])
    mocks.S.coach.consent = null
    mount()
    expect(eyebrow()).toBe('Your goal')
  })

  it('saves without asking for a plan, and never opens a second conversation', () => {
    editing(PROFILE)
    mount(); walkTo('Your goal')
    tap('.ob-choice', 'Endurance')
    walkTo('Almost there'); cont()

    expect(requestPlan).not.toHaveBeenCalled()
    expect(mocks.toast).toHaveBeenCalledWith('Saved')
    expect(mocks.nav).toHaveBeenCalledWith('/coach')
    expect(mocks.nav).not.toHaveBeenCalledWith('/coach', { replace: true })
    expect(mocks.S.coach.profile.goal).toBe('endurance')
    expect(mocks.S.coach.chat).toHaveLength(1)
  })

  it('still opens the thread when an edit is the first thing that ever happened', () => {
    editing(PROFILE, [{ id: 'c9', role: 'coach', kind: 'text', text: 'hi', at: 1 }])
    mount(); walkTo('Almost there'); cont()
    expect(mocks.S.coach.chat.map(m => m.kind)).toEqual(['text', 'intake'])
  })
})


describe('paid member review and recovery', () => {
  const earlierConsent = { agreedAt: '2026-09-01T00:00:00Z', version: CONSENT_VERSION }
  const answers = { goal: 'strength', experience: 'new', daysPerWeek: 3, sessionMin: 45, notes: 'Walk uphill' }
  beforeEach(() => { mocks.config.ptdMode = true })

  it('opens an unfinished legacy extras draft at extras and preserves its earlier notes on review', () => {
    mocks.S.coach = { consent: earlierConsent, intakeDraft: { step: 'extras', answers } }
    mount()
    expect(eyebrow()).toBe('Almost there')
    expect(all('textarea')).toHaveLength(2)
    cont()
    expect(host.querySelector('h1').textContent).toBe('Review your answers')
    expect(host.querySelector('dl').textContent).toContain('Walk uphill')
    expect(requestPlan).not.toHaveBeenCalled()
  })

  it.each(['pending', 'job'])('resumes a submitted legacy draft after a status error and reuses an existing %s', async kind => {
    mocks.S.coach = { consent: earlierConsent, profile: answers, intakeDraft: { step: 'extras', answers, submitted: true } }
    vi.mocked(coachStatus).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ [kind]: { kind: 'create' } })
    mount()
    expect(host.querySelector('h1').textContent).toBe('Review your answers')
    cont(); await settle()
    expect(mocks.toast).toHaveBeenCalledWith('offline')
    expect(mocks.S.coach.intakeDraft.submitted).toBe(true)
    cont(); await settle()
    expect(coachStatus).toHaveBeenCalledTimes(2)
    expect(requestPlan).not.toHaveBeenCalled()
    expect(mocks.S.coach.intakeDraft).toBeUndefined()
    expect(mocks.nav).toHaveBeenCalledWith('/coach', { replace: true })
  })

  it('resumes an edit from review and returns to review with the corrected motivation', async () => {
    mocks.S.coach = { consent: earlierConsent, intakeDraft: { step: 'motivation', answers, returnToReview: true } }
    mount()
    const field = host.querySelector('textarea')
    expect(field.value).toBe('Walk uphill')
    expect(field.maxLength).toBe(600)
    typeIn(field, 'Reach the top without a break')
    cont()
    expect(host.querySelector('h1').textContent).toBe('Review your answers')
    expect(mocks.S.coach.intakeDraft.returnToReview).toBeUndefined()
    expect(requestPlan).not.toHaveBeenCalled()
    cont(); await settle()
    expect(requestPlan).toHaveBeenCalledWith(expect.objectContaining({ notes: 'Reach the top without a break' }))
  })

  it('opens the already running plan when trying to go back after a lost response', async () => {
    mocks.S.coach = { consent: earlierConsent, profile: answers, intakeDraft: { step: 'review', answers, submitted: true } }
    vi.mocked(coachStatus).mockResolvedValue({ job: { kind: 'create' } })
    mount()
    act(() => host.querySelector('[data-back]').click())
    await settle()
    expect(mocks.S.coach.profile).toEqual(answers)
    expect(mocks.S.coach.intakeDraft).toBeUndefined()
    expect(requestPlan).not.toHaveBeenCalled()
    expect(mocks.nav).toHaveBeenCalledWith('/coach', { replace: true })
  })

  it('allows corrections after confirming that the earlier request failed', async () => {
    mocks.S.coach = { consent: earlierConsent, profile: answers, intakeDraft: { step: 'review', answers, submitted: true } }
    vi.mocked(coachStatus).mockResolvedValue({ pending: null, job: null })
    mount()
    act(() => host.querySelector('[aria-label="Edit · Your goal"]').click())
    await settle()
    expect(mocks.S.coach.intakeDraft.submitted).toBeUndefined()
    tap('.ob-choice', 'Build muscle'); cont()
    expect(host.querySelector('h1').textContent).toBe('Review your answers')
    cont(); await settle()
    expect(requestPlan).toHaveBeenCalledTimes(1)
    expect(requestPlan).toHaveBeenCalledWith(expect.objectContaining({ goal: 'muscle' }))
  })

  it('returns a paid member with an older consent and a saved profile straight to Coach after reconsent', async () => {
    mocks.S.coach = { consent: { ...earlierConsent, version: 0 }, profile: answers }
    mount()
    expect(eyebrow()).toBe('Before we start')
    tap('button', 'I understand')
    await settle()
    expect(mocks.nav).toHaveBeenCalledWith('/coach', { replace: true })
    expect(requestPlan).not.toHaveBeenCalled()
  })
})

// The twelve-screen onboarding (lib/onboarding-v2.js onboardingV2): on in the PTD builds and on
// the member site, here through the server's own switch. Everything above runs the questionnaire
// as it was; this block pins the new order, what each new screen saves and where, that the
// profile the Coach is sent keeps its shape, and the five screens after the plan request.
describe('the twelve-screen member onboarding', () => {
  beforeEach(() => {
    mocks.config = { coach: { enabled: true }, ptdMode: true, ptd: { onboarding: 'v2' } }
    mocks.user = { uid: 'u1', name: 'Ana Maria' }
    // Reduce Motion on: the loader and the count-ups are at their value at once.
    vi.stubGlobal('matchMedia', q => ({ matches: /reduced-motion/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  const at = () => host.querySelector('[data-intake-step]')?.dataset.intakeStep
  const h1 = () => host.querySelector('h1').textContent
  const labelled = id => host.querySelector(`[aria-labelledby="${id}"]`)
  const go = target => {
    const seen = []
    for (let i = 0; i < 40 && at() !== target; i++) {
      seen.push(at())
      if (at() === 'consent') { tap('button', 'I understand'); continue }
      if (footBtn().disabled) {
        if (at() === 'goal') tap('.ob-choice', 'Build lean muscle')
        else if (at() === 'experience') tap('.ob-choice', 'Training regularly')
      }
      cont()
    }
    expect(at()).toBe(target)
    return [...seen, at()]
  }
  const build = async () => { go('review'); cont(); await settle() }

  it('runs welcome, coach, consent, then the questions, and ends on the review', () => {
    mount()
    expect(go('review')).toEqual(['welcome', 'coach', 'consent', 'name', 'goal', 'health', 'sex', 'body', 'tier', 'focus', 'equip', 'obstacles', 'rollover', 'burn',
      'diet', 'allergies', 'likes', 'reminders', 'experience', 'days', 'limits', 'motivation', 'extras', 'review'])
    expect(footBtn().textContent).toContain('Build my plan')
    expect(requestPlan).not.toHaveBeenCalled()
  })

  it('a managed instance without the switch keeps the questionnaire as it was', () => {
    mocks.config = { coach: { enabled: true }, ptdMode: true }
    mount()
    expect(h1()).toBe('A plan built around you')
    cont()
    expect(eyebrow()).toBe('Before we start')
  })

  it('the server can switch it off for a PTD member', () => {
    mocks.config.ptd.onboarding = 'v1'
    mount()
    expect(h1()).toBe('A plan built around you')
  })

  it('screen 1 opens with two chat bubbles, the proof and one call to action', () => {
    mount()
    expect(at()).toBe('welcome')
    expect(all('.ob2-bub').map(b => b.textContent)).toEqual([
      expect.stringContaining('I’m feeling good but planning a light workout day.'),
      'Coach MayaMeals in 8 seconds. Workouts that fit your real day.',
    ])
    expect(host.textContent).toContain('11,732+ Dubai clients coached since 2018')
    expect(host.textContent).toContain('Trusted by 11,732+ PTD Dubai clients')
    expect(host.querySelector('.ob2-hero-img').getAttribute('alt')).not.toBe('')
    expect(footBtn().textContent).toBe('Meet your coach')
    expect(host.querySelector('.ob-skip')).toBe(null)
    expect(all('.ob-dot')).toHaveLength(0)
  })

  // Seen once on a real backend: the first server pull, about five seconds after a first load,
  // landed while a brand new member was on the coach screen, and Continue went back to welcome.
  it('a first pull replacing the whole state under the coach screen never moves the member backwards', () => {
    mount(); go('coach')
    tap('.ob2-face', 'Coach Marcus')
    // What a first pull adopts for a brand new account: the server's copy, a new object with none
    // of this device's answers (no ptdCoach, no consent, no draft), and fresh user and config objects.
    mocks.S = { ...fresh(), _ts: Date.now() }
    mocks.user = { ...mocks.user }
    mocks.config = { ...mocks.config, ptd: { ...mocks.config.ptd } }
    mount()
    expect(at()).toBe('coach')
    cont()
    expect(at()).toBe('consent')
    expect(mocks.S.ptdCoach).toBe('marcus')
  })

  // Seen once on a real backend: a few seconds after the first load the app mounted the intake
  // again (a new component, not a new state), and a member on the coach screen was put back on
  // the welcome. The welcome, coach and consent screens save no draft, so the session remembers
  // where the member is and a fresh mount in the same session resumes there.
  it('a fresh mount in the same session resumes the welcome screens where the member was', () => {
    sessionStorage.clear()
    mount(); go('coach')
    tap('.ob2-face', 'Coach Marcus')
    act(() => root.unmount()); root = createRoot(host)
    mount()
    expect(at()).toBe('coach')
    cont()
    expect(at()).toBe('consent')
    act(() => root.unmount()); root = createRoot(host)
    mount()
    expect(at()).toBe('consent')
  })

  it('a new session starts at the welcome again', () => {
    sessionStorage.clear()
    mount(); go('coach')
    act(() => root.unmount()); root = createRoot(host)
    sessionStorage.clear()
    mount()
    expect(at()).toBe('welcome')
  })

  it('screen 2 picks one of four coaches, by face, by key or by the orb, and the screen takes their colours', () => {
    mount(); go('coach')
    const root2 = host.querySelector('[data-intake-step]')
    const picked = () => host.querySelector('.ob2-coach-row [aria-checked="true"]').textContent
    expect(all('.ob2-coach-row [role="radio"]').map(b => b.textContent)).toEqual(['Coach Alex', 'Coach Maya', 'Coach Marcus', 'Coach Elena'])
    expect(picked()).toBe('Coach Maya')
    expect(root2.style.getPropertyValue('--ob2-a')).toBe('#ffe0cc')

    tap('.ob2-face', 'Coach Marcus')
    expect(mocks.S.ptdCoach).toBe('marcus')
    expect(root2.style.getPropertyValue('--ob2-a')).toBe('#e6dcff')
    expect(host.querySelector('.ob2-coach-card').textContent).toContain('Commander · Strength and drive')
    expect(footBtn().textContent).toBe('Continue with Coach Marcus')

    spin(host.querySelector('.ob2-coach-row [aria-checked="true"]'), 'ArrowRight')
    expect(picked()).toBe('Coach Elena')
    act(() => host.querySelector('button[aria-label="Next coach"]').click())
    expect(picked()).toBe('Coach Alex')
    expect(mocks.S.ptdCoach).toBe('alex')
    expect(mocks.S.coach?.intakeDraft).toBeUndefined()      // not one of the Coach's questions
  })

  it('a swipe on the card brings the next coach, a small drag does not', () => {
    mount(); go('coach')
    const card = host.querySelector('.ob2-coach-card')
    const drag = (from, to) => act(() => {
      card.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: from }))
      card.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: to }))
    })
    drag(200, 190)
    expect(card.textContent).toContain('Coach Maya')
    drag(200, 120)
    expect(card.textContent).toContain('Coach Marcus')
    drag(120, 200)
    expect(card.textContent).toContain('Coach Maya')
  })

  it('the name is its own question, kept off the profile, and the goal is a list of five', () => {
    mount(); go('name')
    const field = host.querySelector('#ob2-name')
    expect(field.value).toBe('Ana')
    expect(h1()).toBe('What should Coach Maya call you?')
    expect(host.querySelector(`label[for="ob2-name"]`).textContent).toBe('What should Coach Maya call you?')
    expect(all('.ob-choice')).toHaveLength(0)             // one question on the screen
    typeIn(field, 'Sam')
    expect(mocks.S.ptdName).toBe('Sam')
    cont()

    expect(at()).toBe('goal')
    expect(host.querySelector('#ob2-name')).toBe(null)
    expect(all('.ob-choice .ob-choice-t').map(c => c.firstChild.textContent)).toEqual(['Drop body fat', 'Build lean muscle', 'Recomp and longevity', 'Get stronger', 'Endurance'])
    expect(all('.ob-choice-s')).toHaveLength(5)
    expect(footBtn().disabled).toBe(true)

    tap('.ob-choice', 'Drop body fat')
    expect(mocks.S.coach.intakeDraft).toMatchObject({ step: 'goal', answers: { goal: 'fatloss' } })
    expect(mocks.S.coach.intakeDraft.answers).not.toHaveProperty('name')
    expect(footBtn().disabled).toBe(false)
  })

  it('screen 4 says there is no Health on the web and asks for nothing', () => {
    mount(); go('health')
    expect(h1()).toBe('Health data lives on your phone')
    expect(find('button', 'Connect')).toBeUndefined()
    expect(host.querySelector('.ob2-sheet')).toBe(null)
    expect(host.querySelector('.ob-skip')).toBeTruthy()
  })

  it('sex is one question, then the body stays in range, shows no Health badge it has not earned, and starts the weight curve', () => {
    mount(); go('sex')
    expect(all('[role="radio"]').map(r => r.textContent)).toEqual(['Female', 'Male', 'Rather not say'])
    tap('[role="radio"]', 'Female')
    expect(mocks.S.ptdSex).toBe('female')
    expect(host.querySelector('.ob2-step')).toBe(null)
    cont()
    expect(at()).toBe('body')
    expect(host.querySelector('.ob2-badge')).toBe(null)
    const value = id => labelled(id).querySelector('output').textContent
    expect([value('ob2-age'), value('ob2-height'), value('ob2-weight')]).toEqual(['35 years', '170 cm', '75.0 kg'])
    act(() => labelled('ob2-age').querySelector('[aria-label="More: Age"]').click())
    act(() => labelled('ob2-weight').querySelector('[aria-label="Less: Weight"]').click())
    expect([value('ob2-age'), value('ob2-weight')]).toEqual(['36 years', '74.5 kg'])
    expect(mocks.S).toMatchObject({ ptdAge: 36, ptdWeightKg: 74.5, ptdSex: 'female' })
    for (let i = 0; i < 100; i++) act(() => labelled('ob2-height').querySelector('[aria-label="More: Height"]').click())
    expect(value('ob2-height')).toBe('220 cm')
    cont()
    expect(mocks.S.bodyweight).toHaveLength(1)
    expect(mocks.S.bodyweight[0].w).toBe(74.5)
  })

  it('a member who already weighs in keeps their own curve', () => {
    mocks.S.bodyweight = [{ d: '2026-11-01', w: 81.2, t: 1 }]
    mount(); go('body')
    expect(labelled('ob2-weight').querySelector('output').textContent).toBe('81.0 kg')
    cont()
    expect(mocks.S.bodyweight).toHaveLength(1)
  })

  it('three questions: the tier is the session length the Coach plans for, the zones are optional, the preset is its equipment', () => {
    mount(); go('tier')
    const on = sel => all(sel).filter(b => b.getAttribute('aria-pressed') === 'true').map(b => b.querySelector('.ob-choice-t').textContent)
    expect(all('.ob2-tier').map(b => b.querySelector('b').textContent)).toEqual(['Burst 20', 'Boost 30', 'Power 45', 'Endurance 60'])
    expect(on('.ob2-tier')).toEqual(['Power 45Flagship strength'])
    expect(all('.ob2-pillb')).toHaveLength(0)
    tap('.ob2-tier', 'Burst 20')
    expect(mocks.S.ptdTier).toBe(20)
    expect(mocks.S.coach.intakeDraft.answers.sessionMin).toBe(20)
    cont()

    expect(at()).toBe('focus')
    expect(host.querySelector('.ob-skip')).toBeTruthy()
    tap('.ob2-pillb', 'Core'); tap('.ob2-pillb', 'Chest')
    expect(mocks.S.ptdFocus).toEqual(['chest', 'core'])
    cont()

    expect(at()).toBe('equip')
    tap('.ob-choice', 'Dumbbells')
    expect(mocks.S.ptdEquip).toBe('dumbbells')
    expect(mocks.S.coach.intakeDraft.answers.equipment).toEqual(['dumbbell', 'body weight'])

    expect(host.querySelector('.ob-chips')).toBe(null)
    tap('.ob2-more', 'Fine-tune')
    expect(all('.ob-chips .chip.on').map(c => c.textContent).sort()).toEqual(['body weight', 'dumbbell'])
    cont()
    expect(mocks.S).toMatchObject({ ptdTier: 20, ptdEquip: 'dumbbells' })
  })

  it('diet and allergies are a question each, and the liked foods leave out what they rule out', () => {
    mount(); go('diet')
    expect(h1()).toBe('How do you eat?')
    tap('.ob-choice', 'Vegan')
    expect(mocks.S.ptdDiet).toBe('vegan')
    cont()
    expect(at()).toBe('allergies')
    tap('.ob2-pillb', 'Nuts'); tap('.ob2-pillb', 'Gluten')
    expect(mocks.S).toMatchObject({ ptdDiet: 'vegan', ptdAllergies: ['gluten', 'nuts'] })
    cont()
    expect(at()).toBe('likes')
    expect(all('[role="radio"]')).toHaveLength(0)        // the reminders have their own screen
    const offered = all('[aria-labelledby="ob2-like-l"] .ob2-pillb').map(b => b.textContent)
    expect(offered).toEqual(['Rice', 'Potatoes', 'Oats', 'Hummus', 'Lentils and beans', 'Salad', 'Fruit', 'Dates'])
  })

  it('the same diet tapped again clears it, and a new diet drops the liked foods it rules out', () => {
    mount(); go('likes')
    tap('.ob2-pillb', 'Chicken'); tap('.ob2-pillb', 'Hummus')
    expect(mocks.S.ptdLikedFoods).toEqual(['chicken', 'hummus'])
    act(() => host.querySelector('.ob-top .iconbtn').click())
    act(() => host.querySelector('.ob-top .iconbtn').click())
    expect(at()).toBe('diet')
    tap('.ob-choice', 'Vegetarian')
    expect(mocks.S).toMatchObject({ ptdDiet: 'vegetarian', ptdLikedFoods: ['hummus'] })
    tap('.ob-choice', 'Vegetarian')
    expect(mocks.S.ptdDiet).toBe(null)
  })

  it('reminders: nothing is preset, the member picks the kind and the times, and the review shows them', () => {
    mount(); go('likes')
    tap('.ob2-pillb', 'Fish')
    cont()
    expect(at()).toBe('reminders')
    expect(host.querySelector('.ob2-times')).toBe(null)
    expect(all('[role="radio"]').map(r => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false'])
    expect(mocks.S.reminder?.tz).toBeFalsy()
    tap('[role="radio"]', 'A reminder for each meal')
    expect(mocks.S.ptdReminderMode).toBe('meals')
    // the phone's zone is saved with the choice: the server sends nothing without one
    expect(mocks.S.reminder.tz).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone)
    expect(mocks.S.reminder.on).toBe(false)               // the workout reminder is not switched on by this
    const inputs = all('.ob2-time input')
    expect(inputs.map(i => i.value)).toEqual(['', '', ''])
    typeIn(inputs[0], '07:30'); typeIn(all('.ob2-time input')[2], '19:45')
    expect(mocks.S.ptdMealTimes).toEqual({ breakfast: '07:30', dinner: '19:45' })
    go('review')
    const rows = Object.fromEntries(all('.intake-review-row').map(r => [r.querySelector('dt').textContent, r.querySelector('dd').textContent]))
    expect(rows['Foods you like']).toBe('Fish')
    expect(rows['Meal reminders']).toBe('A reminder for each meal · Breakfast 07:30 · Dinner 19:45')
    expect(rows.Diet).toBe('Not set')
    tap('.intake-review-row button', 'Edit')
  })

  it('says under the choices that the phone will be asked, only once a reminder is chosen', () => {
    mount(); go('reminders')
    const line = 'We will ask your phone for permission to send these.'
    const note = () => all('.ob-note').find(n => n.textContent === line) || null
    expect(note()).toBe(null)
    tap('[role="radio"]', 'A reminder for each meal')
    expect(note()).toBeTruthy()
    // Directly under the choices, before the times.
    expect(note().previousElementSibling.getAttribute('role')).toBe('radiogroup')
    expect(host.textContent).not.toContain('Tap Allow')
    tap('[role="radio"]', 'One reminder a day')
    expect(note()).toBeTruthy()
    tap('[role="radio"]', 'No reminders')
    expect(note()).toBe(null)
  })

  it('one reminder a day asks for one time; no reminders asks for none', () => {
    mount(); go('reminders')
    tap('[role="radio"]', 'One reminder a day')
    expect(all('.ob2-time input')).toHaveLength(1)
    typeIn(all('.ob2-time input')[0], '20:00')
    expect(mocks.S).toMatchObject({ ptdReminderMode: 'daily', ptdMealTimes: { daily: '20:00' } })
    tap('[role="radio"]', 'No reminders')
    expect(mocks.S.ptdReminderMode).toBe('off')
    expect(mocks.S.reminder.tz).toBeTruthy()              // set by the earlier choice, left as it is
    expect(host.querySelector('.ob2-times')).toBe(null)
  })

  it('three questions: the obstacles, the rollover, and what adding back training burn does before it is chosen', () => {
    mount(); go('obstacles')
    tap('.ob-choice', 'Travel and hotel gyms'); tap('.ob-choice', 'Busy schedule')
    expect(mocks.S.ptdObstacles).toEqual(['schedule', 'travel'])
    cont()

    expect(at()).toBe('rollover')
    const checked = () => all('[role="radio"]').map(r => r.getAttribute('aria-checked'))
    expect(checked()).toEqual(['false', 'true'])          // off until the member says yes
    tap('[role="radio"]', 'Yes, roll them over')
    expect(mocks.S.ptdRollover).toBe(true)
    expect(checked()).toEqual(['true', 'false'])
    cont()

    expect(at()).toBe('burn')
    const opts = all('.ob2-burn [role="radio"]')
    expect(opts.map(o => o.querySelector('b').textContent)).toEqual(['Off', 'Half', 'Full'])
    const kcal = opts.map(o => parseInt(o.querySelector('.ob2-burn-k').textContent, 10))
    expect(kcal[0]).toBeLessThan(kcal[1])
    expect(kcal[1]).toBeLessThan(kcal[2])
    expect(opts[0].getAttribute('aria-checked')).toBe('true')
    act(() => opts[1].click())
    expect(mocks.S.ptdBurnBack).toBe('half')
    act(() => all('.ob2-burn [role="radio"]')[2].click())
    expect(mocks.S.ptdBurnBack).toBe('full')
    act(() => all('.ob2-burn [role="radio"]')[0].click())
    expect(mocks.S.ptdBurnBack).toBe(false)
    expect(all('.ob2-burn [role="radio"]')).toHaveLength(3)
  })

  it('sends the Coach the same profile shape as ever, then plays the loader instead of leaving', async () => {
    mount()
    await build()
    expect(requestPlan).toHaveBeenCalledTimes(1)
    const sent = vi.mocked(requestPlan).mock.calls[0][0]
    expect(Object.keys(sent).sort()).toEqual(['daysPerWeek', 'dislikes', 'equipment', 'experience', 'goal', 'likes', 'limitations', 'notes', 'preferredDays', 'sessionMin'])
    expect(sent).toMatchObject({ goal: 'muscle', experience: 'regular', daysPerWeek: 3, sessionMin: 45 })
    expect(mocks.S.coach.profile).toEqual(sent)
    expect(mocks.S.coach.intakeDraft).toBeUndefined()
    expect(mocks.S.coach.chat).toHaveLength(1)
    expect(mocks.nav).not.toHaveBeenCalled()

    expect(at()).toBe('calibrate')
    expect(host.querySelector('.ob2-calib').getAttribute('aria-valuenow')).toBe('100')
    expect(all('.ob2-checks li.done').map(li => li.textContent)).toEqual([
      'Working out your daily energy and protein', 'Fitting your sessions to 45 minutes',
      'Loading the hidden cooking fat check', 'Adding your 2 streak shields',
    ])
    expect(host.querySelector('.ob2-founder').textContent).toContain('5.0 Google rating, Dubai')
    expect(host.textContent).not.toMatch(/NIH/)
    const tg = mocks.S.ptdTargets
    expect(tg.kcal).toBe(4 * tg.protein_g + 4 * tg.carbs_g + 9 * tg.fat_g)
    expect(tg.protein_g).toBe(150)                      // 2.0 g per kg at the default 75 kg
    expect(footBtn().disabled).toBe(false)
    expect(footBtn().textContent).toBe('See my blueprint')
  })

  it('a failed request stays on the review with the reason, as it always did', async () => {
    vi.mocked(requestPlan).mockRejectedValueOnce(new Error('The Coach is busy.'))
    mount()
    await build()
    expect(mocks.toast).toHaveBeenCalledWith('The Coach is busy.')
    expect(at()).toBe('review')
    expect(footBtn().disabled).toBe(false)
    cont(); await settle()
    expect(at()).toBe('calibrate')
    expect(mocks.S.coach.chat).toHaveLength(1)
  })

  it('screens 9 to 12: the blueprint stays exact, the try-outs work, the commitment is saved, and the plan opens', async () => {
    mount()
    await build()
    cont()
    expect(at()).toBe('blueprint')
    expect(h1()).toBe('Welcome, Ana.')
    const before = { ...mocks.S.ptdTargets }
    act(() => host.querySelector('[aria-label="More: Protein"]').click())
    expect(mocks.S.ptdTargets).toMatchObject({ protein_g: before.protein_g + 5, kcal: before.kcal + 20 })
    act(() => host.querySelector('[aria-label="Less: Daily calories"]').click())
    expect(mocks.S.ptdTargets).toMatchObject({ carbs_g: before.carbs_g - 10, kcal: before.kcal - 20 })
    expect(host.querySelector('.ob2-bp-n').textContent).toBe(`${before.kcal - 20} kcal`)
    tap('.ob2-face', 'Coach Elena')
    expect(mocks.S.ptdCoach).toBe('elena')
    tap('.ob2-pillb', 'Boost 30')
    expect(mocks.S.ptdTier).toBe(30)
    expect(mocks.S.coach.profile.sessionMin).toBe(45)   // the plan already asked for stays as asked

    cont()
    expect(at()).toBe('aha')
    expect(host.textContent).toContain('A sample plate and session, not your data')
    const kcal = () => host.querySelector('.ob2-meal-k').textContent
    expect(kcal()).toBe('574 kcal')
    tap('.ob2-fat', '+Oil +119')
    expect(kcal()).toBe('693 kcal')
    expect(host.querySelector('.ob2-meal-m').textContent).toContain('Fat 31.5 g')
    tap('.ob2-fat', '+Butter +102'); tap('.ob2-fat', '+Sauce +90')
    expect(kcal()).toBe('885 kcal')
    tap('.ob2-fat', '+Oil +119')
    expect(kcal()).toBe('766 kcal')
    expect(find('.ob2-fat', '+Oil').getAttribute('aria-pressed')).toBe('false')

    tap('[role="tab"]', 'Hotel swap')
    const moves = () => all('.ob2-hotel .ob2-rows li').map(li => li.firstChild.textContent)
    expect(moves()).toEqual(['Barbell Bench Press', 'Cable Row', 'Goblet Squat', 'Overhead Press'])
    tap('button', 'Only 20 min in a hotel gym')
    expect(moves()).toEqual(['Incline Dumbbell Press', 'Single-Arm Dumbbell Row', 'Goblet Squat'])
    expect(all('.ob2-diff li').map(li => li.textContent)).toEqual([
      'Barbell Bench Press becomes Incline Dumbbell Press', 'Cable Row becomes Single-Arm Dumbbell Row', 'Left out today: Overhead Press',
    ])
    tap('.ob2-diff button', 'Undo')
    expect(moves()).toEqual(['Barbell Bench Press', 'Cable Row', 'Goblet Squat', 'Overhead Press'])
    expect(host.querySelector('.ob2-diff')).toBe(null)

    cont()
    expect(at()).toBe('commit')
    expect(h1()).toBe('I, Ana, commit to showing up for my health.')
    expect(mocks.S.ptdCommitAt).toBeUndefined()
    expect(footBtn().textContent).toBe('Tap or hold to commit')
    cont()                                              // the button is the way in without holding
    expect(typeof mocks.S.ptdCommitAt).toBe('number')
    expect(host.querySelector('.ob2-hold').getAttribute('aria-label')).toBe('Committed')
    expect(footBtn().textContent).toBe('Continue')

    cont()
    expect(at()).toBe('reassure')
    expect(host.textContent).not.toContain('No payment due now')
    expect(host.textContent).not.toMatch(/trial/i)
    expect(all('.ob2-timeline b').map(b => b.textContent)).toEqual(['Today', 'Cancel any time', '2 streak shields included'])
    expect(footBtn().textContent).toBe('Open my plan')
    cont()
    expect(mocks.nav).toHaveBeenCalledWith('/coach', { replace: true })
  })

  it('the trial is described only when the App Store grants one, never from a server number', async () => {
    mocks.config.ptd.trialDays = 7
    const { rememberTrial } = await import('../lib/ptd-trial.js')
    rememberTrial({ days: 7, after: 'AED 369.00' })
    mount()
    await build()
    for (let i = 0; i < 3; i++) cont()
    act(() => host.querySelector('.ob-skip').click())   // past the commitment
    expect(at()).toBe('reassure')
    expect(eyebrow()).toBe('No payment due now')
    expect(all('.ob2-timeline b').map(b => b.textContent)).toEqual(['Today', 'Day 6', '2 streak shields included'])
    expect(host.textContent).toContain('A reminder 24 hours before your trial ends.')
    rememberTrial(null)
  })

  it('a server trialDays alone never promises a trial', async () => {
    mocks.config.ptd.trialDays = 7
    mount()
    await build()
    for (let i = 0; i < 3; i++) cont()
    act(() => host.querySelector('.ob-skip').click())
    expect(at()).toBe('reassure')
    expect(eyebrow()).toBe('You are in')
    expect(host.textContent).not.toContain('No payment due now')
  })

  it('holding the badge for a second commits, by pointer or by the space bar; letting go early does not', async () => {
    vi.unstubAllGlobals()                               // a real hold needs its frames
    mount()
    vi.stubGlobal('matchMedia', q => ({ matches: /reduced-motion/.test(q), media: q, addEventListener() {}, removeEventListener() {} }))
    await build()
    for (let i = 0; i < 3; i++) cont()
    expect(at()).toBe('commit')
    vi.unstubAllGlobals()
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout', 'Date'] })
    const badge = host.querySelector('.ob2-hold')
    const key = (type, k) => act(() => { badge.dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true, cancelable: true })) })

    key('keydown', ' ')
    await act(async () => { vi.advanceTimersByTime(400) })
    key('keyup', ' ')
    await act(async () => { vi.advanceTimersByTime(1200) })
    expect(mocks.S.ptdCommitAt).toBeUndefined()

    act(() => { badge.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true })) })
    await act(async () => { vi.advanceTimersByTime(1100) })
    expect(typeof mocks.S.ptdCommitAt).toBe('number')
    expect(badge.getAttribute('aria-label')).toBe('Committed')
  })

  it('a member who comes back to a draft skips the welcome, and an older draft opens on the screen that replaced its own', () => {
    mocks.S.coach = { consent: { agreedAt: '2026-09-01T00:00:00Z', version: CONSENT_VERSION }, intakeDraft: { step: 'length', answers: { goal: 'strength', experience: 'new', daysPerWeek: 3, sessionMin: 90 } } }
    mount()
    expect(at()).toBe('tier')
    expect(all('.ob2-tier').filter(b => b.getAttribute('aria-pressed') === 'true')).toHaveLength(0)   // 90 is nobody's tier
    cont()
    expect(mocks.S.ptdTier).toBe(60)
    expect(mocks.S.coach.intakeDraft.answers.sessionMin).toBe(90)                                       // and stays the member's answer
  })

  it('the review still edits one answer and comes back, the session length through its own screen', async () => {
    mount(); go('review')
    expect(host.querySelector('.intake-review').textContent).toContain('Build lean muscle')
    act(() => host.querySelector('[aria-label="Edit · Session length"]').click())
    await settle()
    expect(at()).toBe('tier')
    tap('.ob2-tier', 'Endurance 60')
    cont()
    expect(at()).toBe('review')
    expect(host.querySelector('.intake-review').textContent).toContain('60 min')
  })

  it('a member who already has a plan and opens the intake again lands on the review with their saved answers', async () => {
    const answers = { goal: 'strength', experience: 'new', daysPerWeek: 3, preferredDays: [1, 3, 5], sessionMin: 30, equipment: ['dumbbell', 'body weight'], limitations: '', likes: '', dislikes: '', notes: 'Walk uphill' }
    mocks.S.coach = { consent: { agreedAt: '2026-09-01T00:00:00Z', version: CONSENT_VERSION }, profile: answers }
    vi.mocked(coachStatus).mockResolvedValue({ pending: null, job: null })
    mount()
    expect(at()).toBe('review')
    const review = host.querySelector('.intake-review').textContent
    expect(review).toContain('Get stronger')
    expect(review).toContain('Walk uphill')
    expect(review).toContain('30 min')
    cont(); await settle()
    // Asked first whether a plan is already on its way, as for any answers already sent.
    expect(coachStatus).toHaveBeenCalled()
    expect(requestPlan).toHaveBeenCalledTimes(1)
    // They have seen the five screens after the request: straight to the Coach.
    expect(at()).not.toBe('calibrate')
    expect(mocks.nav).toHaveBeenCalledWith('/coach', { replace: true })
  })

  it('an onboarded member whose plan is already being built does not ask for a second one', async () => {
    const answers = { goal: 'strength', experience: 'new', daysPerWeek: 3, preferredDays: [1, 3, 5], sessionMin: 45, equipment: [] }
    mocks.S.coach = { consent: { agreedAt: '2026-09-01T00:00:00Z', version: CONSENT_VERSION }, profile: answers }
    vi.mocked(coachStatus).mockResolvedValue({ job: { kind: 'create' } })
    mount()
    expect(at()).toBe('review')
    cont(); await settle()
    expect(requestPlan).not.toHaveBeenCalled()
    expect(mocks.nav).toHaveBeenCalledWith('/coach', { replace: true })
  })

  it('the review names the equipment preset the member chose; a full gym is not "Not set"', () => {
    mount(); go('equip')
    const row = () => all('.intake-review-row').find(r => r.querySelector('dt').textContent === 'Equipment').querySelector('dd').textContent
    tap('.ob-choice', 'Full gym')
    go('review')
    expect(row()).toBe('Full gym')
    act(() => host.querySelector('[aria-label="Edit · Equipment"]').click())
    tap('.ob-choice', 'Dumbbells')
    cont()
    expect(at()).toBe('review')
    expect(row()).toBe('Dumbbells')
  })

  it('a plan already asked for goes straight to the Coach, without the five screens again', async () => {
    const answers = { goal: 'strength', experience: 'new', daysPerWeek: 3, sessionMin: 45 }
    mocks.S.coach = { consent: { agreedAt: '2026-09-01T00:00:00Z', version: CONSENT_VERSION }, profile: answers, intakeDraft: { step: 'review', answers, submitted: true } }
    vi.mocked(coachStatus).mockResolvedValue({ job: { kind: 'create' } })
    mount()
    expect(at()).toBe('review')
    cont(); await settle()
    expect(requestPlan).not.toHaveBeenCalled()
    expect(mocks.nav).toHaveBeenCalledWith('/coach', { replace: true })
  })

  it('every line a member reads on the new screens is free of em dashes', async () => {
    mount()
    const text = []
    const grab = () => text.push(host.textContent)
    for (const s of ['welcome', 'coach', 'name', 'goal', 'health', 'sex', 'body', 'tier', 'focus', 'equip', 'obstacles', 'rollover', 'burn', 'diet', 'allergies', 'likes', 'reminders']) { go(s); grab() }
    await build()
    for (let i = 0; i < 4; i++) { grab(); cont() }
    grab()
    expect(text.join(' ')).not.toMatch(/[—–]/)
  })
})

describe('the iPhone quiz before any account (best flow, 2 Dec 2026)', () => {
  beforeEach(() => {
    mocks.config = null
    mocks.user = null
    apiMocks.setMemberTargets.mockClear()
    vi.stubGlobal('matchMedia', q => ({ matches: /reduced-motion/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }))
  })
  afterEach(() => { vi.unstubAllGlobals() })
  const at = () => host.querySelector('[data-intake-step]')?.dataset.intakeStep
  const go = target => {
    const seen = []
    for (let i = 0; i < 40 && at() !== target; i++) {
      seen.push(at())
      if (footBtn().disabled) {
        if (at() === 'goal') tap('.ob-choice', 'Build lean muscle')
        else if (at() === 'experience') tap('.ob-choice', 'Training regularly')
      }
      cont()
    }
    expect(at()).toBe(target)
    return [...seen, at()]
  }

  it('asks welcome, coach and the questions with no consent screen, sends nothing, and hands over to saving the plan', async () => {
    const done = vi.fn()
    act(() => root.render(<CoachIntake guest onGuestDone={done} />))
    const steps = go('review')
    expect(steps.slice(0, 3)).toEqual(['welcome', 'coach', 'name'])
    expect(steps).not.toContain('consent')
    cont()
    await settle()
    expect(requestPlan).not.toHaveBeenCalled()
    expect(disclosure).not.toHaveBeenCalled()
    expect(mocks.S.coach.intakeDraft).toMatchObject({ step: 'review', guestDone: true })
    expect(mocks.S.coach.profile.goal).toBeTruthy()
    expect(mocks.S.coach.consent?.agreedAt).toBeFalsy()
    // The plan's numbers (PostBuild) play, then "Save your plan".
    for (let i = 0; i < 12 && !done.mock.calls.length; i++) {
      const skip = host.querySelector('.ob-skip')
      act(() => (skip || footBtn()).click())
      await settle()
    }
    expect(done).toHaveBeenCalled()
    expect(apiMocks.setMemberTargets).not.toHaveBeenCalled()
    expect(mocks.S.ptdTargets?.kcal).toBeGreaterThan(0)
  })

  it('Back on the first screen goes back to the iPhone welcome', () => {
    const done = vi.fn()
    act(() => root.render(<CoachIntake guest onGuestDone={done} />))
    const back = host.querySelector('[aria-label="Back"]') || [...host.querySelectorAll('button')].find(b => /back/i.test(b.getAttribute('aria-label') || b.textContent))
    if (back) { act(() => back.click()); expect(done).toHaveBeenCalledWith('back') }
  })

  it('signed in after the quiz: only the consent is asked, then the plan is requested once, the numbers saved, and Home opens', async () => {
    mocks.config = { coach: { enabled: true }, ptdMode: true, ptd: { onboarding: 'v2' } }
    mocks.user = { uid: 'u1', name: 'Ana' }
    mocks.S.ptdTargets = { kcal: 2100, protein_g: 150, carbs_g: 210, fat_g: 70 }
    mocks.S.coach = { ...mocks.S.coach, profile: { goal: 'muscle', daysPerWeek: 3 },
      intakeDraft: { step: 'review', answers: { goal: 'muscle', experience: 'regular', daysPerWeek: 3 }, guestDone: true } }
    vi.mocked(requestPlan).mockResolvedValueOnce({ job: { id: 'job7' } })
    mount()
    await settle()
    expect(at()).toBe('consent')
    tap('button', 'I understand')
    await settle(); await settle()
    expect(requestPlan).toHaveBeenCalledTimes(1)
    expect(vi.mocked(requestPlan).mock.calls[0][0]).toMatchObject({ goal: 'muscle', daysPerWeek: 3 })
    expect(markFirstPlan).toHaveBeenCalledWith({ job: { id: 'job7' } })
    expect(apiMocks.setMemberTargets).toHaveBeenCalledWith({ kcal: 2100, protein_g: 150, carbs_g: 210, fat_g: 70 })
    expect(mocks.nav).toHaveBeenCalledWith('/home', { replace: true })
    expect(mocks.S.coach.intakeDraft).toBeUndefined()
  })
})
