// @vitest-environment happy-dom
// Apple 5.1.2(i): a meal photo goes to Google's Gemini model through PTD's service, so the member
// is told and asked once, before the first photo of any kind leaves the phone. The ask lives in
// PhotoButton, the one control every photo way in (meal, library, fridge) goes through. Typing and
// barcodes never ask. The server refuses a photo without the yes (api/server.js); a yes given a
// moment ago may not have reached it yet, so a reading refused for it is retried once after a push.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const m = { S: {}, sheets: [], pushes: 0, answers: [], logged: [] }
  m.snapshot = () => ({
    S: m.S, user: { id: 'u_ana' },
    update: fn => { const next = structuredClone(m.S); fn(next); m.S = next },
    pushState: async () => { m.pushes++ },
  })
  return m
})
vi.mock('../../store/useStore.js', () => {
  const useStore = selector => selector(mocks.snapshot())
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('../../store/useUI.js', () => {
  const state = {
    openSheet: render => { const sheet = { render, closed: false }; sheet.close = () => { sheet.closed = true }; mocks.sheets.push(sheet); return sheet },
    toast: () => {},
  }
  const useUI = selector => selector(state)
  useUI.getState = () => state
  return { useUI }
})
vi.mock('../../lib/api.js', () => ({
  logMemberMeal: vi.fn(async body => {
    mocks.logged.push(body)
    const next = mocks.answers.shift()
    if (next instanceof Error) throw next
    return next || { ok: true, saved: false, analyzed: { title: 'Salmon plate', items: [] } }
  }),
  memberFoodBarcode: vi.fn(), setMemberTargets: vi.fn(),
}))
vi.mock('../../lib/coach-voice.js', () => ({
  voiceSupported: () => false, startDictation: vi.fn(), stopDictation: vi.fn(async () => {}), cancelDictation: vi.fn(async () => {}),
}))

import { QuickLogSheet } from './MealFlows.jsx'
import { foodError } from './ConfirmMeal.jsx'
import { PHOTO_CONSENT_VERSION, hasPhotoConsent, readMealPhoto } from '../../lib/photo-consent.js'
import * as api from '../../lib/api.js'

// Sheets stack in the app: the one underneath stays mounted while the ask is on top of it.
let host, root, topHost, topRoot, picked
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
const click = async el => { act(() => el.click()); await settle() }
const byText = (scope, s) => [...scope.querySelectorAll('button')].find(b => b.textContent.trim() === s)
const showTop = async () => { const sheet = mocks.sheets.at(-1); act(() => topRoot.render(sheet.render(sheet.close))); await settle(); return sheet }
const quick = async (props = {}) => {
  const handlers = { close: vi.fn(), onPhoto: vi.fn(), onWords: vi.fn(), onBarcode: vi.fn(), onFridge: vi.fn(), ...props }
  act(() => root.render(<QuickLogSheet {...handlers} />)); await settle()
  return handlers
}

beforeEach(() => {
  mocks.S = {}; mocks.sheets = []; mocks.pushes = 0; mocks.answers = []; mocks.logged = []
  vi.clearAllMocks()
  // The file picker itself: a click on a file input is what opens it.
  picked = []
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function () { picked.push(this) })
  host = document.createElement('div'); topHost = document.createElement('div')
  document.body.append(host, topHost)
  root = createRoot(host); topRoot = createRoot(topHost)
})
afterEach(() => { act(() => { root.unmount(); topRoot.unmount() }); host.remove(); topHost.remove(); vi.restoreAllMocks() })

describe('AI photo reading: asked once, before the first photo', () => {
  it('the first photo asks first and opens no picker; the sheet says who reads it', async () => {
    await quick()
    await click(byText(host, 'Take a photo'))
    expect(picked).toHaveLength(0)
    expect(mocks.sheets).toHaveLength(1)
    await showTop()
    const ask = topHost.textContent
    expect(topHost.querySelector('h3').textContent).toBe('Your photo is read by AI')
    expect(ask).toContain('To work out what is on your plate, the photo is sent to Google\'s Gemini AI model through PTD\'s service.')
    // Not confirmed from PTD's code or config, so the sheet does not claim it.
    expect(ask).not.toMatch(/train/i)
    expect(ask).toContain('You can still log meals by typing or with a barcode.')
    expect(byText(topHost, 'Allow')).toBeTruthy()
    expect(byText(topHost, 'Not now')).toBeTruthy()
    expect(mocks.S.ptdPhotoConsent).toBeUndefined()
  })

  it('Allow keeps the answer, sends it to the server at once and goes on to the photo that was asked for', async () => {
    await quick()
    await click(byText(host, 'Choose a photo'))
    const sheet = await showTop()
    const before = Date.now()
    await click(byText(topHost, 'Allow'))
    expect(mocks.S.ptdPhotoConsent).toEqual({ at: expect.any(Number), v: 1 })
    expect(mocks.S.ptdPhotoConsent.at).toBeGreaterThanOrEqual(before)
    expect(mocks.pushes).toBe(1)
    expect(sheet.closed).toBe(true)
    // The library, not the camera: the button the member tapped.
    expect(picked).toHaveLength(1)
    expect(picked[0].type).toBe('file')
    expect(picked[0].hasAttribute('capture')).toBe(false)
    expect(api.logMemberMeal).not.toHaveBeenCalled()
  })

  it('Not now closes the ask and leaves the member where they were, with nothing kept or sent', async () => {
    const h = await quick()
    await click(byText(host, 'Take a photo'))
    const sheet = await showTop()
    await click(byText(topHost, 'Not now'))
    expect(sheet.closed).toBe(true)
    expect(mocks.S.ptdPhotoConsent).toBeUndefined()
    expect(mocks.pushes).toBe(0)
    expect(picked).toHaveLength(0)
    expect(h.onPhoto).not.toHaveBeenCalled()
    expect(h.close).not.toHaveBeenCalled()
    expect(api.logMemberMeal).not.toHaveBeenCalled()
  })

  it('once allowed, a photo opens the camera straight away; a new version of the wording asks again', async () => {
    mocks.S = { ptdPhotoConsent: { at: Date.now(), v: PHOTO_CONSENT_VERSION } }
    await quick()
    await click(byText(host, 'Take a photo'))
    expect(mocks.sheets).toHaveLength(0)
    expect(picked).toHaveLength(1)
    expect(picked[0].getAttribute('capture')).toBe('environment')

    mocks.S = { ptdPhotoConsent: { at: Date.now(), v: PHOTO_CONSENT_VERSION - 1 } }
    await click(byText(host, 'Take a photo'))
    expect(mocks.sheets).toHaveLength(1)
    expect(picked).toHaveLength(1)
  })

  it('a fridge photo asks the same question', async () => {
    await quick({ only: 'fridge' })
    await click(byText(host, 'Photo of my fridge'))
    expect(picked).toHaveLength(0)
    await showTop()
    expect(topHost.textContent).toContain('Your photo is read by AI')
    await click(byText(topHost, 'Allow'))
    expect(picked).toHaveLength(1)
  })

  it('typing a meal and scanning a barcode never ask', async () => {
    const h = await quick()
    await click(byText(host, 'Say or type it'))
    await click(byText(host, 'Scan a barcode'))
    expect(h.onWords).toHaveBeenCalledTimes(1)
    expect(h.onBarcode).toHaveBeenCalledTimes(1)
    expect(mocks.sheets).toHaveLength(0)
  })

  it('hasPhotoConsent: only a yes with a time, at the current version', () => {
    expect(PHOTO_CONSENT_VERSION).toBe(1)
    expect(hasPhotoConsent({ ptdPhotoConsent: { at: 1, v: 1 } })).toBe(true)
    for (const c of [undefined, null, true, { v: 1 }, { at: 1, v: 0 }, { at: 1, v: '1' }, { at: 'now', v: 1 }]) {
      expect(hasPhotoConsent({ ptdPhotoConsent: c })).toBe(false)
    }
    expect(hasPhotoConsent(null)).toBe(false)
  })
})

describe('AI photo reading: what the server says about it', () => {
  const refusal = () => Object.assign(new Error('Allow AI photo reading first.'), { status: 403, code: 'photo-consent' })

  it('a yes that has not reached the server yet: pushed, then the reading is asked once more', async () => {
    mocks.S = { ptdPhotoConsent: { at: Date.now(), v: 1 } }
    mocks.answers = [refusal()]
    const r = await readMealPhoto({ imageBase64: 'QUJD', save: false })
    expect(r.analyzed.title).toBe('Salmon plate')
    expect(mocks.pushes).toBe(1)
    expect(mocks.logged).toHaveLength(2)
  })

  it('no yes on this phone: the refusal stands, nothing is asked again', async () => {
    mocks.answers = [refusal()]
    await expect(readMealPhoto({ imageBase64: 'QUJD', save: false })).rejects.toMatchObject({ code: 'photo-consent' })
    expect(mocks.pushes).toBe(0)
    expect(mocks.logged).toHaveLength(1)
  })

  it('the refusal as api() really throws it (code in e.data): pushed and asked again (PR #9 review)', async () => {
    mocks.S = { ptdPhotoConsent: { at: Date.now(), v: 1 } }
    mocks.answers = [Object.assign(new Error('Allow AI photo reading first.'), { status: 403, data: { code: 'photo-consent' } })]
    const r = await readMealPhoto({ imageBase64: 'QUJD', save: false })
    expect(r.analyzed.title).toBe('Salmon plate')
    expect(mocks.pushes).toBe(1)
    expect(mocks.logged).toHaveLength(2)
    expect(foodError({ status: 403, data: { code: 'photo-consent' } })).toBe('Allow AI photo reading first.')
  })

  it('other failures are not retried', async () => {
    mocks.S = { ptdPhotoConsent: { at: Date.now(), v: 1 } }
    mocks.answers = [Object.assign(new Error('limit'), { status: 429, code: 'limit' })]
    await expect(readMealPhoto({ imageBase64: 'QUJD', save: false })).rejects.toMatchObject({ code: 'limit' })
    expect(mocks.logged).toHaveLength(1)
  })

  it('the refusal reads as what to do, not as a membership problem', () => {
    expect(foodError({ status: 403, code: 'photo-consent' })).toBe('Allow AI photo reading first.')
    expect(foodError({ status: 403, code: 'membership' })).toBe('An active membership is needed to log meals.')
  })
})
