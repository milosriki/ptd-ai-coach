// @vitest-environment happy-dom
// A member's streak is the daily one with shields (the Today and Progress rooms). The older
// question "How strict should your streak be?" belongs to the weekly streak with freezes, so a
// member is not asked it on Today; everyone else still is, once, as before.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { useStore } from '../store/useStore.js'
import Home from './Home.jsx'

vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../sheets.jsx', () => ({
  starterPlanSheet: vi.fn(), bwSheet: vi.fn(), goalSheet: vi.fn(), dayOverrideSheet: vi.fn(),
  calendarSheet: vi.fn(), startFlow: vi.fn(), bwDeltaColor: () => '', weighInsSheet: vi.fn(),
}))
vi.mock('../lib/use-member-fuel.js', () => ({ useMemberFuel: () => [null, () => {}] }))
vi.mock('../components/today/TodayRoom.jsx', () => ({ default: () => <div data-testid="today-room" /> }))

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); useStore.setState({ user: null, config: null }) })

const today = new Date().toISOString().slice(0, 10)
const mountAs = (user, config) => {
  useStore.setState(s => ({
    S: { ...s.S, routines: [{ id: 'r1', name: 'Push', ex: [] }], workouts: [{ id: 'w1', d: today, start: Date.now() - 4e6, end: Date.now() - 3e6, entries: [] }],
      bodyweight: [], dayPlan: {}, week: {}, active: null, modules: undefined, streakRuleAsk: true, streakRule: undefined },
    user, config,
  }))
  act(() => root.render(<Home />))
}
const ASK = 'How strict should your streak be?'

describe('the weekly streak question on Home', () => {
  it('is asked of a new profile outside the members build, as before', () => {
    mountAs(null, null)
    expect(host.textContent).toContain(ASK)
  })

  it('is not asked of a member, whose streak is the daily one with shields', () => {
    mountAs({ id: 'u1', name: 'Fresh Member' }, { ptdMode: true })
    expect(host.querySelector('[data-testid="today-room"]')).toBeTruthy()
    expect(host.textContent).not.toContain(ASK)
  })
})
