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
    analyzed: null,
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
}))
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
  mocks.search = ''; mocks.setParams = vi.fn(); mocks.sheets = []; mocks.toasts = []
  mocks.day = DAY(); mocks.dayError = null; mocks.logged = []; mocks.removed = []; mocks.restored = []; mocks.targets = []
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

  it('a spoon of oil on a logged meal goes in as its own line', async () => {
    await mount(<FoodStudio />)
    await click(byText(host, '+Oil +119'))
    expect(mocks.logged.at(-1)).toMatchObject({ save: true, title: 'Cooking olive oil', kcal: 119, fat_g: 13.5, logged_date: TODAY })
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
