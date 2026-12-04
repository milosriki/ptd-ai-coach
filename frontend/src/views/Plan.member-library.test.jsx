// @vitest-environment happy-dom
// The members' dock has four rooms (Today, Food, Train, Progress) and no Exercises tab, so the
// exercise library must still have a way in: a row at the foot of the Train room, under the tour
// anchor the tab carried. Everyone else keeps the tab and gets no second way in.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Plan from './Plan.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: null, nav: null, config: null, user: null }
  state.snapshot = () => ({
    S: state.S,
    user: state.user,
    config: state.config,
    update: mut => { const next = structuredClone(state.S); mut(next); state.S = next },
  })
  return state
})
vi.mock('../store/useStore.js', () => {
  const useStore = selector => (selector ? selector(mocks.snapshot()) : mocks.snapshot())
  useStore.getState = mocks.snapshot
  return { useStore, DEF: { reminder: { time: '17:30' } }, hasData: () => false }
})
vi.mock('react-router-dom', () => ({ useNavigate: () => (...a) => mocks.nav(...a) }))
vi.mock('../lib/mobile.js', () => ({ MOBILE: false, isAndroid: () => Promise.resolve(false), shareExport: vi.fn(), syncReminder: vi.fn() }))
vi.mock('../sheets.jsx', () => ({ starterPlanSheet: vi.fn(), dayAssignSheet: vi.fn() }))
// The hub above the schedule has its own tests; here only the way into the library matters.
vi.mock('../components/train/TrainHub.jsx', () => ({ default: () => null }))

let host, root
beforeEach(() => {
  mocks.nav = vi.fn()
  mocks.S = { unit: 'kg', workouts: [], exWeights: {}, week: {}, dayPlan: {}, routines: [] }
  mocks.config = {}
  mocks.user = null
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove() })

const libraryRow = () => host.querySelector('[data-tour="tab-library"] button')

describe('the exercise library from the Train room', () => {
  it('gives a member a row that opens the library', () => {
    mocks.config = { ptdMode: true }
    mocks.user = { id: 'u1', name: 'Milos' }
    act(() => root.render(<Plan />))
    const row = libraryRow()
    expect(row).toBeTruthy()
    expect(row.textContent).toContain('Exercises')
    act(() => row.click())
    expect(mocks.nav).toHaveBeenCalledWith('/library')
  })

  it('shows no such row outside the members build, where the Exercises tab is still in the bar', () => {
    act(() => root.render(<Plan />))
    expect(libraryRow()).toBeNull()
  })
})
