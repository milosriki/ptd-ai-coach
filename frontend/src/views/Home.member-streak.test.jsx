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
const heads = () => [...host.querySelectorAll('.card-head-title')].map(el => el.textContent)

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

// The same goes for the card: "N week streak" with its freezes is the weekly streak. A member
// already reads the daily one in the Today room, so Home does not show a second streak under it.
describe('the week streak card on Home', () => {
  it('is shown outside the members build, as before', () => {
    mountAs(null, null)
    expect(host.querySelector('.streak-card')).toBeTruthy()
    expect(heads().some(h => /week streak/.test(h))).toBe(true)
  })

  it('is not shown to a member', () => {
    mountAs({ id: 'u1', name: 'Fresh Member' }, { ptdMode: true })
    expect(host.querySelector('[data-testid="today-room"]')).toBeTruthy()
    expect(host.querySelector('.streak-card')).toBeNull()
    expect(host.textContent).not.toMatch(/week streak/i)
  })

  it('leaves a member the weekly sets line in a card of its own, as with Motivation off', () => {
    mountAs({ id: 'u1', name: 'Fresh Member' }, { ptdMode: true })
    act(() => useStore.setState(s => ({ S: { ...s.S, homeMuscleSets: true } })))
    expect(host.querySelector('.streak-card')).toBeNull()
    expect(host.querySelector('.wsets-solo')).toBeTruthy()
  })
})
