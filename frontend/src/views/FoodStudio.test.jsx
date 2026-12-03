// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const m = {
    S: {}, user: { id: 'u_ana' }, search: '', setParams: null, sheets: [], toasts: [],
    day: null, dayError: null, logged: [], removed: [], restored: [], targets: [],
    photo: { base64: 'QUJD', mimeType: 'image/jpeg', dataUrl: 'data:image/jpeg;base64,QUJD', thumb: 'data:image/jpeg;base64,dGg=' },
    analyzed: null, scanned: null, product: null, barcodeError: null, lookedUp: [],
  }
  m.snapshot = () => ({ S: m.S, user: m.user, config: {}, update: fn => { const next = structuredClone(m.S); fn(next); m.S = next } })
  return m
})
vi.mock('../store/useStore.js', () => {
  const useStore = selector => selector(mocks.snapshot())
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('../store/useUI.js', () => {
  const state = {
    openSheet: render => { const sheet = { render, closed: false }; sheet.close = () => { sheet.closed = true }; mocks.sheets.push(sheet); return sheet },
    toast: (msg, opts) => mocks.toasts.push({ msg, ...opts }),
  }
  const useUI = selector => selector(state)
  useUI.getState = () => state
  return { useUI }
})
vi.mock('react-router-dom', () => ({
  useSearchParams: () => [new URLSearchParams(mocks.search), mocks.setParams],
}))
vi.mock('../lib/api.js', () => ({
  memberFoodDay: vi.fn(async () => { if (mocks.dayError) throw mocks.dayError; return structuredClone(mocks.day) }),
  logMemberMeal: vi.fn(async body => {
    mocks.logged.push(body)
    if (body.save === false) return { ok: true, saved: false, analyzed: structuredClone(mocks.analyzed) }
    return { ok: true, saved: true, meal: { id: 'm_new', title: body.title, kcal: body.kcal, protein_g: body.protein_g, carbs_g: body.carbs_g, fat_g: body.fat_g, source: body.source, items: body.items } }
  }),
  deleteMemberMeal: vi.fn(async id => { mocks.removed.push(id); return { ok: true } }),
  restoreMemberMeal: vi.fn(async id => { mocks.restored.push(id); return { ok: true } }),
  setMemberTargets: vi.fn(async t => { mocks.targets.push(t); return { ok: true } }),
  memberFoodBarcode: vi.fn(async code => {
    mocks.lookedUp.push(code)
    if (mocks.barcodeError) throw mocks.barcodeError
    return { ok: true, found: true, product: structuredClone(mocks.product) }
  }),
}))
// No camera in these tests: the scanner hands back the code a member would have scanned.
vi.mock('../lib/scan.js', () => ({ webScanner: async () => false, scanCode: async () => (mocks.scanned ? { value: mocks.scanned, fmt: 'ean_13' } : null) }))
vi.mock('../lib/meal-image.js', async orig => ({
  ...(await orig()),
  normaliseMealPhoto: vi.fn(async () => mocks.photo),
  saveThumb: vi.fn(),
  thumbOf: vi.fn(() => null),
}))
vi.mock('../lib/coach-voice.js', () => ({
  voiceSupported: () => false, startDictation: vi.fn(async () => ({ ok: false })), stopDictation: vi.fn(async () => {}), cancelDictation: vi.fn(async () => {}),
}))
vi.mock('../lib/mobile.js', () => ({ MOBILE: false }))
vi.mock('../food-studio.css', () => ({}))

import FoodStudio from './FoodStudio.jsx'
import ConfirmMeal from '../components/food/ConfirmMeal.jsx'
import { todayISO } from '../lib/format.js'
import { shiftDate, parseMealText, draftFromRecipe, RECIPES } from '../lib/nutrition-studio.js'
import * as api from '../lib/api.js'

const TODAY = todayISO()
const DAY = () => ({
  memberId: 'u_ana', linked: true, date: TODAY,
  targets: { kcal: 2200, protein_g: 170, carbs_g: 220, fat_g: 70, goal_type: 'fat_loss' },
  totals: { kcal: 513, protein_g: 98, carbs_g: 39, fat_g: 30, fibre_g: 8 },
  meals: [{ id: 'm1', title: 'Chicken bowl', meal_slot: 'lunch', kcal: 513, protein_g: 98, carbs_g: 39, fat_g: 30, fibre_g: 8, source: 'photo_ai',
    items: [{ name: 'Grilled chicken', grams: 180, kcal: 300, protein_g: 60, carbs_g: 2, fat_g: 6 }, { name: 'Rice', grams: 150, kcal: 213, protein_g: 38, carbs_g: 37, fat_g: 24 }] }],
  week: [{ date: shiftDate(TODAY, -1), kcal: 2055, protein: 150, logged: true }, { date: TODAY, kcal: 513, protein: 98, logged: true }],
  adaptive: { ready: false },
})

let host, root, sheetHost, sheetRoot
const settle = async () => { for (let i = 0; i < 8; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
const mount = async el => { act(() => root.render(el)); await settle() }
const text = () => host.textContent
const click = async el => { act(() => el.click()); await settle() }
const byText = (scope, s, sel = 'button') => [...scope.querySelectorAll(sel)].find(b => b.textContent.includes(s))
// The last sheet the screen opened, drawn the way the app's sheet layer would draw it.
const openSheet = async () => { const sheet = mocks.sheets.at(-1); act(() => sheetRoot.render(sheet.render(sheet.close))); await settle(); return sheet }
const type = async (input, value) => {
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value').set
  act(() => { setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })) })
  await settle()
}

beforeEach(() => {
  // Reduce Motion: figures are their value at once, so a test reads what a member ends up seeing.
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} })
  mocks.S = { ptdRollover: true }
  mocks.user = { id: 'u_ana' }
  mocks.search = ''; mocks.setParams = vi.fn(); mocks.sheets = []; mocks.toasts = []
  mocks.day = DAY(); mocks.dayError = null; mocks.logged = []; mocks.removed = []; mocks.restored = []; mocks.targets = []
  mocks.scanned = null; mocks.barcodeError = null; mocks.lookedUp = []
  mocks.product = { barcode: '5449000000996', name: 'Cola Original', serving: '330 ml', serving_g: 330, kcal: 139, protein_g: 0, carbs_g: 35, fat_g: 0, fibre_g: 0, source: 'openfoodfacts' }
  mocks.analyzed = { title: 'Salmon plate', kcal: 520, protein_g: 40, carbs_g: 30, fat_g: 26, fibre_g: 5,
    items: [{ name: 'Salmon', grams: 170, kcal: 350, protein_g: 34, carbs_g: 0, fat_g: 22 }, { name: 'Rice', grams: 120, kcal: 170, protein_g: 6, carbs_g: 30, fat_g: 4 }], coachTip: 'Good protein.' }
  vi.clearAllMocks()
  host = document.createElement('div'); sheetHost = document.createElement('div')
  document.body.append(host, sheetHost)
  root = createRoot(host); sheetRoot = createRoot(sheetHost)
})
afterEach(() => { act(() => { root.unmount(); sheetRoot.unmount() }); host.remove(); sheetHost.remove() })

describe('Food Studio: the day', () => {
  it('shows what is left with yesterday\'s rollover, the macros left, the bank and the meal', async () => {
    await mount(<FoodStudio />)
    expect(api.memberFoodDay).toHaveBeenCalledWith(TODAY)
    // 2,200 + 145 rolled over from yesterday - 513 eaten
    expect(host.querySelector('.fs-hero-num').textContent).toBe('1,832')
    expect(text()).toContain('Calories left')
    expect(text()).toContain('+145 rollover')
    expect([...host.querySelectorAll('.fs-macro-num')].map(n => n.textContent)).toEqual(['72g', '181g', '40g'])
    expect(text()).toContain('Protein left')
    expect(text()).toContain('/10 score')
    // two logged days: 2 x 2,200 + 145 - (2,055 + 513)
    expect(text()).toContain('1,977 kcal in your 7-day bank')
    expect(text()).toContain('Chicken bowl')
    expect(text()).toContain('Photo reading · editable')
    expect(host.querySelectorAll('.fs-day')).toHaveLength(7)
  })

  it('keeps the weekly bank back on a member\'s first logged day', async () => {
    mocks.day = { ...DAY(), week: [{ date: TODAY, kcal: 513, protein: 98, logged: true }] }
    await mount(<FoodStudio />)
    expect(text()).toContain('Calories left')
    expect(text()).not.toContain('7-day bank')
  })

  it('the ring switches between calories left and calories eaten', async () => {
    await mount(<FoodStudio />)
    await click(host.querySelector('.fs-hero-main'))
    expect(host.querySelector('.fs-hero-num').textContent).toBe('513')
    expect(text()).toContain('Calories eaten')
  })

  it('going over is said calmly and never as a negative number', async () => {
    mocks.day.totals.kcal = 2600
    await mount(<FoodStudio />)
    expect(host.querySelector('.fs-hero-num').textContent).toBe('255')
    expect(text()).toContain('Calories over, and that is fine')
    expect(text()).not.toContain('-255')
    expect(host.querySelector('.fs-ring.over')).not.toBeNull()
  })

  it('says so when the log cannot be read, shows no numbers, and tries again', async () => {
    mocks.dayError = Object.assign(new Error('down'), { status: 503 })
    await mount(<FoodStudio />)
    expect(text()).toContain('Your meal totals are unavailable right now')
    expect(host.querySelector('.fs-hero')).toBeNull()
    expect(host.querySelector('.fs-macro')).toBeNull()
    mocks.dayError = null
    await click(byText(host, 'Try again'))
    expect(host.querySelector('.fs-hero-num').textContent).toBe('1,832')
  })

  it('says so when the account is not connected', async () => {
    mocks.day = { memberId: 'u_ana', linked: false, date: TODAY, meals: [], week: [] }
    await mount(<FoodStudio />)
    expect(text()).toContain('Sign in again to connect your meal history')
    expect(byText(host, 'Sign in again')).toBeTruthy()
    expect(host.querySelector('.fs-hero')).toBeNull()
  })

  it('never shows another member\'s answer', async () => {
    mocks.day.memberId = 'u_ben'
    await mount(<FoodStudio />)
    expect(text()).toContain('Your meal totals are unavailable right now')
    expect(text()).not.toContain('Chicken bowl')
  })

  it('without targets shows what was eaten and offers to set them', async () => {
    mocks.day.targets = { kcal: null, protein_g: null, carbs_g: null, fat_g: null, goal_type: null }
    await mount(<FoodStudio />)
    expect(host.querySelector('.fs-hero-num').textContent).toBe('513')
    expect(text()).toContain('Protein eaten')
    await click(byText(host, 'Set daily targets'))
    await openSheet()
    await click(byText(sheetHost, 'Save targets'))
    expect(mocks.targets[0]).toEqual({ kcal: 2000, protein_g: 140, carbs_g: 200, fat_g: 65 })
  })

  it('another day of the strip loads that day', async () => {
    await mount(<FoodStudio />)
    await click(host.querySelectorAll('.fs-day')[5])
    expect(api.memberFoodDay).toHaveBeenLastCalledWith(shiftDate(TODAY, -1))
    expect(text()).toContain('Logged that day')
  })
})

describe('Food Studio: water, fasting, rollover', () => {
  it('adds a glass of water to the day, and takes one off', async () => {
    await mount(<FoodStudio />)
    await click(host.querySelector('.fs-add'))
    expect(mocks.S.ptdWater).toEqual({ [TODAY]: 250 })
    await mount(<FoodStudio />)
    await click(host.querySelector('.fs-water .fs-round'))
    expect(mocks.S.ptdWater[TODAY]).toBe(0)
  })

  it('starts a fast on the plan picked', async () => {
    await mount(<FoodStudio />)
    expect(host.querySelector('.fs-fast').textContent).toContain('16:8')
    await click(host.querySelector('.fs-fast'))
    await openSheet()
    await click(byText(sheetHost, 'Start fast now'))
    expect(mocks.S.ptdFast.plan).toBe('16:8')
    expect(mocks.S.ptdFast.startedAt).toBeGreaterThan(0)
  })

  it('rollover can be switched off, and the budget follows', async () => {
    await mount(<FoodStudio />)
    await click(byText(host, 'rollover'))
    expect(mocks.S.ptdRollover).toBe(false)
    await mount(<FoodStudio />)
    expect(host.querySelector('.fs-hero-num').textContent).toBe('1,687')
    expect(text()).toContain('Rollover off')
  })
})

describe('Food Studio: meals', () => {
  it('removes a meal and offers Undo, which brings it back', async () => {
    await mount(<FoodStudio />)
    await click(host.querySelector('.fs-del'))
    expect(mocks.removed).toEqual(['m1'])
    const toast = mocks.toasts.at(-1)
    expect(toast).toMatchObject({ msg: 'Meal removed', action: 'Undo' })
    await act(async () => { await toast.onAction() })
    expect(mocks.restored).toEqual(['m1'])
  })

  it('clears the remembered food day when its last meal is deleted and restores it on Undo', async () => {
    const yesterday = shiftDate(TODAY, -1)
    mocks.S = { ...mocks.S, ptdFoodDays: [yesterday, TODAY] }
    const origDelete = api.deleteMemberMeal.getMockImplementation()
    const origRestore = api.restoreMemberMeal.getMockImplementation()
    const mealSnapshot = structuredClone(mocks.day.meals[0])
    api.deleteMemberMeal.mockImplementationOnce(async id => {
      mocks.removed.push(id)
      mocks.day.meals = []
      mocks.day.totals = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fibre_g: 0 }
      return { ok: true }
    })
    api.restoreMemberMeal.mockImplementationOnce(async id => {
      mocks.restored.push(id)
      mocks.day.meals = [mealSnapshot]
      return { ok: true }
    })
    try {
      await mount(<FoodStudio />)
      await click(host.querySelector('.fs-del'))
      expect(mocks.S.ptdFoodDays).toEqual([yesterday])
      const toast = mocks.toasts.at(-1)
      await act(async () => { await toast.onAction() })
      expect(mocks.S.ptdFoodDays).toEqual([yesterday, TODAY])
    } finally {
      api.deleteMemberMeal.mockImplementation(origDelete)
      api.restoreMemberMeal.mockImplementation(origRestore)
    }
  })

  it('keeps the remembered food day when another meal still remains on that day', async () => {
    mocks.S = { ...mocks.S, ptdFoodDays: [TODAY] }
    mocks.day.meals.push({ ...structuredClone(mocks.day.meals[0]), id: 'm2', title: 'Greek yogurt' })
    api.deleteMemberMeal.mockImplementationOnce(async id => {
      mocks.removed.push(id)
      mocks.day.meals = mocks.day.meals.filter(m => m.id !== id)
      return { ok: true }
    })
    await mount(<FoodStudio />)
    await click(host.querySelector('.fs-del'))
    expect(mocks.S.ptdFoodDays).toEqual([TODAY])
  })

  it('a spoon of oil on a logged meal goes in as its own line', async () => {
    mocks.S = { ...mocks.S, ptdFoodDays: [] }
    await mount(<FoodStudio />)
    await click(byText(host, '+Oil +119'))
    expect(mocks.logged.at(-1)).toMatchObject({ save: true, title: 'Cooking olive oil', kcal: 119, fat_g: 13.5, logged_date: TODAY })
    expect(mocks.S.ptdFoodDays).toEqual([TODAY])
  })

  it('never writes ptdFoodDays into a newly switched account if addFat or Undo resolves after account change', async () => {
    mocks.S = { ...mocks.S, ptdFoodDays: [TODAY] }
    let releaseLog
    api.logMemberMeal.mockImplementationOnce(() => new Promise(resolve => { releaseLog = resolve }))
    await mount(<FoodStudio />)
    act(() => { byText(host, '+Oil +119').click() })
    await settle()
    // Account switches on shared phone before POST finishes
    mocks.user = { id: 'u_ben' }
    mocks.S = { ptdRollover: true, ptdFoodDays: [] }
    releaseLog({ ok: true, saved: true, meal: { id: 'm_oil', title: 'Cooking olive oil', kcal: 119 } })
    await settle()
    expect(mocks.S.ptdFoodDays).toEqual([])
  })

  it('still clears ptdFoodDays when deleting the day\'s only meal even if the post-delete refresh fails', async () => {
    const yesterday = shiftDate(TODAY, -1)
    mocks.S = { ...mocks.S, ptdFoodDays: [yesterday, TODAY] }
    await mount(<FoodStudio />)
    api.deleteMemberMeal.mockImplementationOnce(async id => {
      mocks.removed.push(id)
      mocks.dayError = new Error('temporary 503')
      return { ok: true }
    })
    await click(host.querySelector('.fs-del'))
    expect(mocks.S.ptdFoodDays).toEqual([yesterday])
  })

  it('does not erase ptdFoodDays if a concurrent +Oil addition supersedes the delete refresh', async () => {
    mocks.S = { ...mocks.S, ptdFoodDays: [TODAY] }
    await mount(<FoodStudio />)
    let releaseDeleteRefresh
    api.deleteMemberMeal.mockImplementationOnce(async id => {
      mocks.removed.push(id)
      api.memberFoodDay.mockImplementationOnce(() => new Promise(resolve => { releaseDeleteRefresh = resolve }))
      return { ok: true }
    })
    act(() => { host.querySelector('.fs-del').click() })
    await settle()
    // While the delete refresh is pending, member taps +Oil; the new meal succeeds and refreshes.
    mocks.day.meals = [{ id: 'm_oil', title: 'Cooking olive oil', meal_slot: 'snack', kcal: 119, protein_g: 0, carbs_g: 0, fat_g: 13.5, fibre_g: 0, source: 'manual' }]
    await click(byText(host, '+Oil +119'))
    releaseDeleteRefresh({ ...DAY(), meals: [] })
    await settle()
    expect(mocks.S.ptdFoodDays).toEqual([TODAY])
  })

  it('opens the way in the dock asked for, once, and clears the request', async () => {
    mocks.search = 'log=voice'
    await mount(<FoodStudio />)
    expect(mocks.setParams).toHaveBeenCalledWith({}, { replace: true })
    await openSheet()
    expect(sheetHost.textContent).toContain('Say or type your meal')
  })

  it('?log=photo and ?log=fridge open on a real button for the camera; an unknown value opens nothing', async () => {
    mocks.search = 'log=photo'
    await mount(<FoodStudio />)
    await openSheet()
    expect(sheetHost.textContent).toContain('Take a photo')
    expect(sheetHost.querySelector('input[type=file][capture]')).not.toBeNull()
    expect(sheetHost.textContent).not.toContain('Scan a barcode')
    act(() => root.unmount()); root = createRoot(host)
    mocks.search = 'log=fridge'; mocks.sheets = []
    await mount(<FoodStudio />)
    await openSheet()
    expect(sheetHost.textContent).toContain('Photo of my fridge')
    act(() => root.unmount()); root = createRoot(host)
    mocks.search = 'log=everything'; mocks.sheets = []
    await mount(<FoodStudio />)
    expect(mocks.sheets).toHaveLength(0)
    expect(mocks.setParams).toHaveBeenCalledWith({}, { replace: true })
  })

  it('words become a list to confirm', async () => {
    mocks.search = 'log=voice'
    await mount(<FoodStudio />)
    await openSheet()
    await type(sheetHost.querySelector('textarea'), 'two eggs on toast')
    await click(byText(sheetHost, 'Review meal'))
    await openSheet()
    expect(sheetHost.textContent).toContain('Eggs')
    expect(sheetHost.textContent).toContain('Sourdough toast')
    expect(sheetHost.textContent).toContain('From your words · editable')
  })

  it('Recipes lists the recipes, and one opens on the confirm sheet', async () => {
    await mount(<FoodStudio />)
    await click(byText(host, 'Recipes'))
    await openSheet()
    expect(sheetHost.querySelectorAll('.fs-recipe')).toHaveLength(RECIPES.length)
    await click(sheetHost.querySelector('.fs-recipe'))
    await click(byText(sheetHost, 'Log this meal'))
    await openSheet()
    expect(sheetHost.textContent).toContain('PTD recipe')
  })
})

describe('Confirm meal', () => {
  const kcal = () => sheetHost.querySelector('.fs-totals-kcal .fs-count').textContent
  const render = async props => { act(() => sheetRoot.render(<ConfirmMeal date={TODAY} close={props.close || (() => {})} {...props} />)); await settle() }

  it('reads a photo without storing it, then shows the list to correct', async () => {
    const onSaved = vi.fn(), close = vi.fn()
    await render({ file: { type: 'image/jpeg', name: 'lunch.jpg' }, onSaved, close })
    // The member's own day goes with a reading, so "left today" is counted on their date.
    expect(mocks.logged[0]).toEqual({ imageBase64: 'QUJD', mimeType: 'image/jpeg', save: false, logged_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) })
    expect(sheetHost.textContent).toContain('Salmon')
    expect(kcal()).toBe('520')
    expect(onSaved).not.toHaveBeenCalled()
    // a spoon of oil: 520 + 119, and the list still adds up to the meal
    await click(byText(sheetHost, '+Oil +119'))
    expect(kcal()).toBe('639')
    await click(byText(sheetHost, 'Confirm and log'))
    const stored = mocks.logged.at(-1)
    expect(stored.save).toBe(true)
    expect(stored.source).toBe('photo_ai')
    expect(stored.items.map(i => i.name)).toEqual(['Salmon', 'Rice', 'Cooking olive oil'])
    expect(stored.kcal).toBe(639)
    expect(Math.round(stored.items.reduce((a, i) => a + i.kcal, 0) * 10) / 10).toBe(stored.kcal)
    expect(stored.logged_date).toBe(TODAY)
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(close).toHaveBeenCalledTimes(1)
    expect(mocks.toasts.at(-1).msg).toBe('Meal logged')
  })

  it('a portion stepped down takes its numbers with it', async () => {
    await render({ draft: draftFromRecipe(RECIPES[0]) })
    expect(kcal()).toBe('404')
    // 200 g of chicken at 310 kcal, less 10 g: 388.5 kcal, shown as a whole number
    await click(sheetHost.querySelector('.fs-stepper button'))
    expect(kcal()).toBe('389')
    expect(sheetHost.querySelector('.fs-stepper input').value).toBe('190')
  })

  it('"half" is fixed on the spot; other words send the photo and the list back to be read again', async () => {
    await render({ file: { type: 'image/jpeg', name: 'lunch.jpg' } })
    await type(sheetHost.querySelector('#fs-fix-in'), 'half portion')
    await click(byText(sheetHost, 'Fix results'))
    expect(kcal()).toBe('260')
    expect(mocks.logged).toHaveLength(1)
    mocks.analyzed = { title: 'Grilled salmon plate', kcal: 430, protein_g: 40, carbs_g: 30, fat_g: 16, items: [{ name: 'Grilled salmon', grams: 170, kcal: 430, protein_g: 40, carbs_g: 30, fat_g: 16 }] }
    await type(sheetHost.querySelector('#fs-fix-in'), 'grilled, not fried')
    await click(byText(sheetHost, 'Fix results'))
    const sent = mocks.logged.at(-1)
    expect(sent.save).toBe(false)
    expect(sent.fixResults.issue).toBe('grilled, not fried')
    expect(sent.fixResults.imageBase64).toBe('QUJD')
    expect(sent.fixResults.previousFoodData.items).toHaveLength(2)
    expect(kcal()).toBe('430')
  })

  it('shows the score, its five factors, three tips and the nutrition facts', async () => {
    await render({ draft: parseMealText('chicken shawarma with hummus and fattoush') })
    expect(sheetHost.querySelectorAll('.fs-factors li')).toHaveLength(5)
    expect(sheetHost.querySelectorAll('.fs-tips li')).toHaveLength(3)
    expect(sheetHost.querySelector('.fs-facts table').textContent).toContain('Sodium')
    expect(sheetHost.querySelector('.fs-health-score b').textContent).toMatch(/^([1-9]|10)$/)
  })

  it('says why when the reading fails, and stores nothing', async () => {
    api.logMemberMeal.mockRejectedValueOnce(Object.assign(new Error('limit'), { status: 429, code: 'limit' }))
    await render({ file: { type: 'image/jpeg', name: 'lunch.jpg' } })
    expect(sheetHost.querySelector('[role=alert]').textContent).toContain('photo readings')
    expect(byText(sheetHost, 'Try again')).toBeTruthy()
    expect(mocks.logged).toHaveLength(0)
  })

  it('a meal with every portion at zero cannot be confirmed', async () => {
    const draft = parseMealText('eggs')
    draft.rows[0].qty = 0
    await render({ draft })
    expect(byText(sheetHost, 'Confirm and log').disabled).toBe(true)
  })
})

// The two counters the Progress room's badges read (lib/ptd-badge-counts.js): a meal scored 8 or
// higher is counted when it is saved, a fast when it is ended with its hours done.
describe('Food Studio: what the badges count', () => {
  const logWords = async words => {
    act(() => root.unmount()); root = createRoot(host)
    mocks.search = 'log=voice'; mocks.sheets = []
    await mount(<FoodStudio />)
    await openSheet()
    await type(sheetHost.querySelector('textarea'), words)
    await click(byText(sheetHost, 'Review meal'))
    await openSheet()
    await click(byText(sheetHost, 'Confirm and log'))
  }

  it('counts a saved meal scored 8 or higher, once', async () => {
    await logWords('two eggs on toast')
    expect(mocks.logged.at(-1)).toMatchObject({ save: true, title: expect.any(String) })
    expect(mocks.S.ptdHighScoreMeals).toBe(1)
    expect(mocks.S.ptdScoredMeals).toEqual(['m_new'])
    // the day is read again after the save, as before
    expect(api.memberFoodDay.mock.calls.length).toBeGreaterThan(1)
  })

  it('does not count a saved meal scored under 8', async () => {
    await logWords('pizza and beer')
    expect(mocks.logged.at(-1)).toMatchObject({ save: true })
    expect(mocks.S.ptdHighScoreMeals).toBeUndefined()
  })

  it('does not count a spoon of oil added to a logged meal', async () => {
    await mount(<FoodStudio />)
    await click(byText(host, '+Oil +119'))
    expect(mocks.logged.at(-1)).toMatchObject({ save: true, title: 'Cooking olive oil' })
    expect(mocks.S.ptdHighScoreMeals).toBeUndefined()
  })

  const endFast = async () => {
    act(() => root.unmount()); root = createRoot(host)
    mocks.sheets = []
    await mount(<FoodStudio />)
    await click(host.querySelector('.fs-fast'))
    await openSheet()
    await click(byText(sheetHost, 'End fast'))
  }

  it('counts a fast ended after its hours, once', async () => {
    mocks.S = { ...mocks.S, ptdFast: { plan: '16:8', startedAt: Date.now() - 17 * 3600000 } }
    await endFast()
    expect(mocks.S.ptdFast.startedAt).toBe(0)
    expect(mocks.S.ptdFastsDone).toBe(1)
    // the same sheet's End fast pressed again has no running fast to count
    await click(byText(sheetHost, 'End fast'))
    expect(mocks.S.ptdFastsDone).toBe(1)
  })

  it('does not count a fast ended early', async () => {
    mocks.S = { ...mocks.S, ptdFast: { plan: '16:8', startedAt: Date.now() - 2 * 3600000 } }
    await endFast()
    expect(mocks.S.ptdFast.startedAt).toBe(0)
    expect(mocks.S.ptdFastsDone).toBeUndefined()
  })
})

describe('Food Studio: a barcode', () => {
  const scan = async code => {
    mocks.scanned = code
    mocks.search = 'log=barcode'
    await mount(<FoodStudio />)
    await openSheet()
  }

  it('looks the code up and opens the product on the confirm sheet to check and edit before it is logged', async () => {
    await scan('5449000000996')
    expect(mocks.lookedUp).toEqual(['5449000000996'])
    expect(mocks.sheets.at(-2).closed).toBe(true)
    await openSheet()
    expect(sheetHost.textContent).toContain('Confirm meal')
    expect(sheetHost.querySelector('#fs-meal-title').value).toBe('Cola Original')
    expect(sheetHost.textContent).toContain('Cola Original (330 ml)')
    expect(sheetHost.textContent).toContain('Barcode')
    expect(mocks.logged).toHaveLength(0)
    // the member halves the can before saving: what is stored is what they confirmed
    await type(sheetHost.querySelector('.fs-fix input'), 'half')
    await click(byText(sheetHost, 'Fix results'))
    await click(byText(sheetHost, 'Confirm and log'))
    expect(mocks.logged.at(-1)).toMatchObject({ save: true, source: 'barcode', barcode: '5449000000996', title: 'Cola Original', kcal: 69.5 })
  })

  it('a code the food database does not know falls back to typing the numbers from the pack', async () => {
    mocks.barcodeError = Object.assign(new Error('not found'), { status: 404, code: 'not-found' })
    await scan('12345678')
    await openSheet()
    expect(sheetHost.textContent).toContain('Barcode scanned')
    expect(sheetHost.textContent).toContain('Code 12345678')
    expect(sheetHost.querySelector('#fs-m-title')).not.toBeNull()
    expect(mocks.toasts.at(-1).msg).toBe('No product found for that code. Type the numbers from the pack.')
  })

  it('an unavailable lookup falls back to typing it in, as before', async () => {
    mocks.barcodeError = Object.assign(new Error('down'), { status: 502, code: 'upstream' })
    await scan('5449000000996')
    await openSheet()
    expect(sheetHost.querySelector('#fs-m-title')).not.toBeNull()
    expect(mocks.toasts.at(-1).msg).toBe('Barcode lookup is unavailable right now. Type the numbers from the pack.')
  })

  it('a code that is not 8 to 14 digits is not looked up, it goes straight to typing', async () => {
    await scan('https://example.test/qr')
    await openSheet()
    expect(mocks.lookedUp).toEqual([])
    expect(sheetHost.querySelector('#fs-m-title')).not.toBeNull()
  })
})

describe('Food Studio: a packaged meal scores the same everywhere', () => {
  it('the feed shows the score the confirm sheet showed', async () => {
    const items = [{ name: 'Protein bar', qty: 1, unit: 'serving', kcal: 210, protein_g: 30, carbs_g: 20, fat_g: 7, sugar_g: 5 }]
    mocks.day.meals = [{ id: 'm2', title: 'Protein bar', meal_slot: 'snack', kcal: 210, protein_g: 30, carbs_g: 20, fat_g: 7, fibre_g: 0, source: 'barcode', items }]
    await mount(<FoodStudio />)
    expect(host.querySelector('.fs-meal-kcal').textContent).toContain('8/10')
    const rows = [{ id: 'r1', name: 'Protein bar', unit: 'serving', qty: 1, baseQty: 1, kcal: 210, protein_g: 30, carbs_g: 20, fat_g: 7, fibre_g: 0, sugar_g: 5, sodium_mg: 0, ethanol_g: 0 }]
    act(() => sheetRoot.render(<ConfirmMeal draft={{ title: 'Protein bar', source: 'barcode', rows }} date={TODAY} close={() => {}} />))
    await settle()
    expect(sheetHost.querySelector('.fs-health-score').textContent).toBe('8/10')
  })
})

describe('Food Studio: a saved meal is a food day', () => {
  it('writes the day of the saved meal into the remembered food days, once', async () => {
    mocks.S = { ...mocks.S, ptdFoodDays: [shiftDate(TODAY, -3)] }
    mocks.search = 'log=voice'
    await mount(<FoodStudio />)
    await openSheet()
    await type(sheetHost.querySelector('textarea'), 'two eggs on toast')
    await click(byText(sheetHost, 'Review meal'))
    await openSheet()
    await click(byText(sheetHost, 'Confirm and log'))
    expect(mocks.S.ptdFoodDays).toEqual([shiftDate(TODAY, -3), TODAY])
    // the same day again adds nothing
    await click(byText(host, 'Log a meal'))
    await openSheet()
    await click(byText(sheetHost, 'Say or type it'))
    await openSheet()
    await type(sheetHost.querySelector('textarea'), 'banana')
    await click(byText(sheetHost, 'Review meal'))
    await openSheet()
    await click(byText(sheetHost, 'Confirm and log'))
    expect(mocks.logged.filter(b => b.save)).toHaveLength(2)
    expect(mocks.S.ptdFoodDays).toEqual([shiftDate(TODAY, -3), TODAY])
  })

  // lib/ptd-restore.js restoreAfterMeal: the third meal of the day after a break restores it here,
  // without the member opening Progress.
  it('the third meal of the day after a break restores the streak', async () => {
    const workouts = [-7, -6, -4, -2].map(n => ({ id: 'w' + n, d: shiftDate(TODAY, n), entries: [] }))
    mocks.S = { ...mocks.S, workouts, ptdFoodDays: [] }
    mocks.day = { ...mocks.day, date: TODAY, meals: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }
    mocks.search = 'log=voice'
    await mount(<FoodStudio />)
    await openSheet()
    await type(sheetHost.querySelector('textarea'), 'chicken and rice')
    await click(byText(sheetHost, 'Review meal'))
    await openSheet()
    await click(byText(sheetHost, 'Confirm and log'))
    await settle()
    expect(mocks.S.ptdRestores).toEqual([{ day: shiftDate(TODAY, -1), on: TODAY }])
  })

  it('a meal saved for an earlier day of the strip marks that day, not today', async () => {
    mocks.S = { ...mocks.S, ptdFoodDays: [] }
    await mount(<FoodStudio />)
    const yesterday = shiftDate(TODAY, -1)
    await click([...host.querySelectorAll('.fs-day')].at(-2))
    expect(api.memberFoodDay).toHaveBeenLastCalledWith(yesterday)
    await click(byText(host, 'Log a meal'))
    await openSheet()
    await click(byText(sheetHost, 'Say or type it'))
    await openSheet()
    await type(sheetHost.querySelector('textarea'), 'two eggs on toast')
    await click(byText(sheetHost, 'Review meal'))
    await openSheet()
    await click(byText(sheetHost, 'Confirm and log'))
    expect(mocks.logged.at(-1).logged_date).toBe(yesterday)
    expect(mocks.S.ptdFoodDays).toEqual([yesterday])
  })
})
