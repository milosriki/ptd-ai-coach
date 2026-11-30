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

import ProgressRoom from './ProgressRoom.jsx'

let host, root
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove(); mocks.S = {}; mocks.user = null; mocks.config = null; food.day = null; food.saved = null })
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
