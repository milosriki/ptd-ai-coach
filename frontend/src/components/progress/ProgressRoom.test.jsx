// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: {}, user: null, config: null }
  state.snapshot = () => ({
    S: state.S, user: state.user, config: state.config,
    update: mut => { const next = structuredClone(state.S); mut(next); state.S = next },
  })
  return state
})
vi.mock('../../store/useStore.js', () => {
  const useStore = selector => selector(mocks.snapshot())
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('../../lib/use-member-fuel.js', () => ({ useMemberFuel: () => [null, () => {}] }))
const food = vi.hoisted(() => ({ day: null, saved: null }))
vi.mock('../../lib/api.js', () => ({
  memberFoodDay: async () => { if (!food.day) throw new Error('unavailable'); return food.day },
  setMemberTargets: async t => { food.saved = t; return { ok: true } },
}))
vi.mock('../../lib/format.js', async orig => ({ ...(await orig()), todayISO: () => '2026-11-30' }))
vi.mock('../../progress-room.css', () => ({}))
// Sheets are captured, not shown: a test renders one itself when it needs to look inside.
const ui = vi.hoisted(() => ({ sheets: [], navs: [], cards: [] }))
vi.mock('../../store/useUI.js', () => {
  const state = {
    openSheet: (render, opts = {}) => { const s = { render, opts, closed: false }; ui.sheets.push(s); return { close: () => { s.closed = true } } },
    toast: () => {},
  }
  const useUI = sel => sel(state)
  useUI.getState = () => state
  return { useUI }
})
vi.mock('react-router-dom', () => ({ useNavigate: () => to => ui.navs.push(to) }))
vi.mock('../../lib/ptd-progress-card.js', async orig => ({ ...(await orig()), progressCardImage: async words => { ui.cards.push(words); return null } }))

import ProgressRoom from './ProgressRoom.jsx'

let host, root
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove(); mocks.S = {}; mocks.user = null; mocks.config = null; food.day = null; food.saved = null; ui.sheets = []; ui.navs = []; ui.cards = [] })
// Renders a captured sheet into its own host, as the app's sheet layer would.
function showSheet(s) {
  const el = document.createElement('div'); document.body.appendChild(el)
  const r = createRoot(el)
  act(() => r.render(s.render(() => { s.closed = true })))
  return { el, done: () => { act(() => r.unmount()); el.remove() } }
}
const settle = async () => { for (let i = 0; i < 6; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
const mount = () => act(() => root.render(<ProgressRoom />))
const day = d => ({ id: d, d, entries: [] })

describe('ProgressRoom', () => {
  it('draws nothing for a profile that is not a member', () => {
    mocks.S = { workouts: [day('2026-11-30')] }
    mount()
    expect(host.innerHTML).toBe('')
  })

  it('shows a new member 0 days, the 2 starting shields and an empty grid', () => {
    mocks.user = { id: 'u1', name: 'Milos' }; mocks.config = { ptdMode: true }; mocks.S = { workouts: [] }
    mount()
    expect(host.textContent).toContain('0 days in a row')
    expect(host.textContent).toContain('2 shields')
    expect(host.querySelectorAll('.progress-grid .progress-cell')).toHaveLength(84)
    expect(host.querySelectorAll('.progress-grid .progress-cell.l0')).toHaveLength(84)
    expect(host.querySelectorAll('.progress-badge')).toHaveLength(12)
    expect(host.querySelectorAll('.progress-badge.on')).toHaveLength(0)
  })

  it('reads the streak, the grid and the first badge back from real workouts', () => {
    mocks.user = { id: 'u1', name: 'Milos' }; mocks.config = { ptdMode: true }
    mocks.S = { workouts: [day('2026-11-28'), day('2026-11-29'), day('2026-11-30')] }
    mount()
    expect(host.textContent).toContain('3 days in a row')
    expect(host.querySelectorAll('.progress-grid .progress-cell.l2')).toHaveLength(3)
    expect(host.querySelector('.progress-cell.today').className).toContain('l2')
    const on = [...host.querySelectorAll('.progress-badge.on')].map(el => el.textContent)
    expect(on).toHaveLength(1)
    expect(on[0]).toContain('First spark')
  })

  it('opens Hotel warrior after the first adapted workout', () => {
    mocks.user = { id: 'u1', name: 'Milos' }; mocks.config = { ptdMode: true }
    mocks.S = { workouts: [day('2026-11-30')], ptdAdaptDays: ['2026-11-30'] }
    mount()
    const on = [...host.querySelectorAll('.progress-badge.on')].map(el => el.textContent)
    expect(on.some(b => b.includes('Hotel warrior'))).toBe(true)
  })

  it('the flex day is the member\'s pick and is saved', () => {
    mocks.user = { id: 'u1', name: 'Milos' }; mocks.config = { ptdMode: true }; mocks.S = { workouts: [] }
    mount()
    const fri = [...host.querySelectorAll('.progress-flex button')].find(b => b.textContent === 'Fri')
    act(() => fri.click())
    expect(mocks.S.ptdFlexDay).toBe(5)
  })

  it('shows no check-in when nutrition is unavailable, and waits while there is too little data', async () => {
    mocks.user = { id: 'u1', name: 'Milos' }; mocks.config = { ptdMode: true }; mocks.S = { workouts: [] }
    mount(); await settle()
    expect(host.querySelector('.progress-checkin')).toBeNull()
    act(() => root.unmount()); root = createRoot(host)
    food.day = { linked: true, targets: { kcal: 2200, protein_g: 165, carbs_g: 220, fat_g: 73 }, adaptive: { ready: false } }
    mount(); await settle()
    expect(host.querySelector('.progress-checkin').textContent).toContain('Not enough data yet')
  })

  it('applies the weekly check-in in one tap and remembers the week', async () => {
    mocks.user = { id: 'u1', name: 'Milos' }; mocks.config = { ptdMode: true }; mocks.S = { workouts: [] }
    food.day = { linked: true, targets: { kcal: 2200, protein_g: 165, carbs_g: 220, fat_g: 73 }, adaptive: { ready: true, recommendedKcal: 1900, trendWeightKg: 84.2 } }
    mount(); await settle()
    const go = host.querySelector('.progress-checkin-go')
    expect(host.querySelector('.progress-checkin').textContent).toContain('A small trim')
    await act(async () => { go.click() }); await settle()
    expect(food.saved.kcal).toBeLessThan(2200)
    expect(4 * food.saved.protein_g + 4 * food.saved.carbs_g + 9 * food.saved.fat_g).toBe(food.saved.kcal)
    expect(mocks.S.ptdCheckIn).toEqual({ week: '2026-11-30', kcal: food.saved.kcal })
  })
  // The Food room writes these two counters (lib/ptd-badge-counts.js); here they open their badges.
  it('opens Clean precision at 2 high-score meals and Fasting discipline at 5 fasts, not before', () => {
    mocks.user = { id: 'u1', name: 'Milos' }; mocks.config = { ptdMode: true }
    const on = () => [...host.querySelectorAll('.progress-badge.on')].map(el => el.textContent)
    mocks.S = { workouts: [], ptdHighScoreMeals: 1, ptdFastsDone: 4 }
    mount()
    expect(on()).toHaveLength(0)
    act(() => root.unmount()); root = createRoot(host)
    mocks.S = { workouts: [], ptdHighScoreMeals: 2, ptdFastsDone: 5 }
    mount()
    expect(on().some(b => b.includes('Clean precision'))).toBe(true)
    expect(on().some(b => b.includes('Fasting discipline'))).toBe(true)
    expect(on()).toHaveLength(2)
  })
})

// 23, 24 active; 25 a shield; 26 active; 27 the last shield; 28 active; 29 (yesterday) missed with
// no shield left: a 4 day streak ended.
const BROKE = ['2026-11-23', '2026-11-24', '2026-11-26', '2026-11-28']
const member = S => { mocks.user = { id: 'u1', name: 'Milos Vukovic' }; mocks.config = { ptdMode: true }; mocks.S = S }
const meals = n => ({ linked: true, date: '2026-11-30', meals: Array.from({ length: n }, (_, i) => ({ id: 'm' + i })) })

describe('ProgressRoom: streak restore', () => {
  it('offers the restore the day after a 3+ day streak ended with no shield, with today\'s meals', async () => {
    member({ workouts: [], ptdFoodDays: BROKE }); food.day = meals(1)
    mount(); await settle()
    const card = host.querySelector('.progress-restore')
    expect(card.textContent).toContain('Your 4 day streak ended.')
    expect(card.textContent).toContain('No shields left. Log three meals today and the 4 days come back.')
    expect(card.textContent).toContain('1 of 3 meals logged')
    expect(card.querySelectorAll('.progress-restore-bar span')).toHaveLength(3)
    expect(card.querySelectorAll('.progress-restore-bar span.on')).toHaveLength(1)
    const go = [...card.querySelectorAll('button')].find(b => b.textContent === 'Restore my streak')
    act(() => go.click())
    expect(ui.navs).toEqual(['/food?log=photo'])
    expect(card.textContent).not.toMatch(/AED|\$|buy|pay/i)
  })

  it('without today\'s meal count shows the offer without the bar', async () => {
    member({ workouts: [], ptdFoodDays: BROKE })
    mount(); await settle()
    const card = host.querySelector('.progress-restore')
    expect(card.textContent).toContain('Your 4 day streak ended.')
    expect(card.querySelector('.progress-restore-bar')).toBeNull()
    expect(card.textContent).not.toContain('of 3 meals logged')
  })

  it('"Start a new streak instead" declines it for that break', async () => {
    member({ workouts: [], ptdFoodDays: BROKE }); food.day = meals(0)
    mount(); await settle()
    const no = [...host.querySelectorAll('.progress-restore button')].find(b => b.textContent === 'Start a new streak instead')
    act(() => no.click())
    expect(mocks.S.ptdRestoreDeclined).toBe('2026-11-29')
    act(() => root.unmount()); root = createRoot(host)
    mount(); await settle()
    expect(host.querySelector('.progress-restore')).toBeNull()
    expect(mocks.S.ptdRestores).toBeUndefined()
  })

  it('the third meal today restores the missed day, and the streak carries on', async () => {
    member({ workouts: [], ptdFoodDays: BROKE }); food.day = meals(3)
    mount(); await settle()
    expect(mocks.S.ptdRestores).toEqual([{ day: '2026-11-29', on: '2026-11-30' }])
    act(() => root.unmount()); root = createRoot(host)
    mount(); await settle()
    expect(host.querySelector('.progress-restore').textContent).toContain('Your streak is back.')
    expect(host.querySelector('.progress-streak').textContent).toContain('4 days in a row')
  })

  it('is not offered when a restore was used in the last 30 days', async () => {
    member({ workouts: [], ptdFoodDays: BROKE, ptdRestores: [{ day: '2026-11-09', on: '2026-11-10' }] }); food.day = meals(3)
    mount(); await settle()
    expect(host.querySelector('.progress-restore')).toBeNull()
    expect(mocks.S.ptdRestores).toEqual([{ day: '2026-11-09', on: '2026-11-10' }])
  })
})

describe('ProgressRoom: shield used', () => {
  it('says the streak is safe, with the shields left and the streak, in words for 0, 1 and 2', async () => {
    // 26, 27, 28 active, 29 missed: one shield covered it, one left
    member({ workouts: [], ptdFoodDays: ['2026-11-26', '2026-11-27', '2026-11-28'] })
    mount(); await settle()
    const card = host.querySelector('.progress-shield-used')
    expect(card.textContent).toContain('Shield used. Your streak is safe.')
    expect(card.textContent).toContain('You missed yesterday, so one shield covered it.')
    expect(card.textContent).toContain('You have 1 shield left. Your streak stands at 3.')
    act(() => root.unmount()); root = createRoot(host)
    // 26 active, 27 a shield, 28 active, 29 the last shield
    member({ workouts: [], ptdFoodDays: ['2026-11-26', '2026-11-28'] })
    mount(); await settle()
    expect(host.querySelector('.progress-shield-used').textContent).toContain('You have no shields left. Your streak stands at 2.')
  })

  it('is not shown when yesterday was logged', async () => {
    member({ workouts: [], ptdFoodDays: ['2026-11-28', '2026-11-29'] })
    mount(); await settle()
    expect(host.querySelector('.progress-shield-used')).toBeNull()
  })
})

describe('ProgressRoom: milestones and sharing', () => {
  it('shows the 3 day milestone once, with the marks, and remembers it', async () => {
    member({ workouts: [day('2026-11-28'), day('2026-11-29'), day('2026-11-30')] })
    mount(); await settle()
    const sheets = ui.sheets.filter(s => s.opts.kind === 'center')
    expect(sheets).toHaveLength(1)
    expect(mocks.S.ptdMilestonesSeen).toEqual(['streak-3'])
    const view = showSheet(sheets[0])
    expect(view.el.textContent).toContain('3 days in a row.')
    expect(view.el.querySelectorAll('.progress-ms-mark')).toHaveLength(5)
    expect(view.el.querySelectorAll('.progress-ms-mark.on')).toHaveLength(1)
    // Share makes the picture through the share card sheet: first name, streak and marks only
    act(() => [...view.el.querySelectorAll('button')].find(b => b.textContent.includes('Share')).click())
    const share = ui.sheets.at(-1)
    expect(share.opts.kind).not.toBe('center')
    const shown = showSheet(share); await settle()
    expect(ui.cards[0]).toEqual({ name: 'Milos', big: '3', title: '3 days in a row', marks: [{ label: '3', on: true }, { label: '10', on: false }, { label: '50', on: false }, { label: '100', on: false }, { label: '365', on: false }] })
    shown.done()
    act(() => [...view.el.querySelectorAll('button')].find(b => b.textContent === 'Keep going').click())
    expect(sheets[0].closed).toBe(true)
    view.done()
    // seen: not shown again
    act(() => root.unmount()); root = createRoot(host); ui.sheets = []
    mount(); await settle()
    expect(ui.sheets.filter(s => s.opts.kind === 'center')).toHaveLength(0)
  })

  it('an unlocked badge can be shared; a locked one cannot', async () => {
    member({ workouts: [day('2026-11-28'), day('2026-11-29'), day('2026-11-30')], ptdMilestonesSeen: ['streak-3'] })
    mount(); await settle()
    const btn = host.querySelector('.progress-badge.on button')
    expect(btn.getAttribute('aria-label')).toBe('Share First spark')
    expect(host.querySelectorAll('.progress-badge:not(.on) button')).toHaveLength(0)
    act(() => btn.click())
    const shown = showSheet(ui.sheets.at(-1)); await settle()
    expect(ui.cards[0]).toEqual({ name: 'Milos', title: 'First spark', sub: '3 days in a row' })
    shown.done()
  })
})
