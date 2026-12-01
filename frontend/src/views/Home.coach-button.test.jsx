// @vitest-environment happy-dom
// The member's coach button on the Today room while /api/config is still on its way (a slow
// phone network on a cold start): it says it is loading, not "Coach unavailable", which told a
// member on slow data that the coach was down.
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
vi.mock('../components/today/TodayRoom.jsx', () => ({ default: ({ coachAction }) => <div data-testid="today-room">{coachAction}</div> }))

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.stubEnv('VITE_PTD_COACH', '1')
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllEnvs(); useStore.setState({ user: null, config: null }) })

const mountWith = config => {
  useStore.setState(s => ({
    S: { ...s.S, routines: [], workouts: [], bodyweight: [], dayPlan: {}, week: {}, active: null, modules: undefined },
    user: { id: 'u1', name: 'Layla Haddad' }, config,
  }))
  act(() => root.render(<Home />))
}
const button = () => host.querySelector('[data-testid="today-room"] button')

describe("the member's coach button", () => {
  it('says Loading… and stays disabled while the config has not arrived', () => {
    mountWith(null)
    expect(button().textContent).toContain('Loading…')
    expect(button().disabled).toBe(true)
    expect(host.textContent).not.toContain('Coach unavailable')
  })

  it('says Coach unavailable once the server has said it has no coach', () => {
    mountWith({ ptdMode: true, coach: null })
    expect(button().textContent).toContain('Coach unavailable')
  })

  it('opens the intake once the coach is on', () => {
    mountWith({ ptdMode: true, coach: { enabled: true } })
    expect(button().textContent).toContain('Build my plan')
    expect(button().disabled).toBe(false)
  })
})
