// @vitest-environment happy-dom
// A member's streak is the daily one with shields, in the Progress room at the top of Stats. The
// "Week streak" card with its freezes and "How streaks work" is the older weekly streak: a member
// does not get it under the daily one. Everyone else keeps it, as before.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Stats from './Stats.jsx'

const mocks = vi.hoisted(() => ({ S: null, user: null, config: null }))
vi.mock('../store/useStore.js', () => {
  const snapshot = () => ({ S: mocks.S, user: mocks.user, config: mocks.config, update: () => {} })
  const useStore = selector => selector(snapshot())
  useStore.getState = snapshot
  return { useStore }
})
vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))
vi.mock('../sheets.jsx', () => ({
  bwSheet: () => {}, goalSheet: () => {}, calendarSheet: () => {}, workoutDetailSheet: () => {}, exerciseHistorySheet: () => {},
  WorkoutRow: () => null, bwDeltaColor: () => 'inherit', weighInsSheet: () => {},
}))
vi.mock('../components/LineChart.jsx', () => ({ default: () => null }))
vi.mock('../components/Heatmap.jsx', () => ({ default: () => null }))
vi.mock('../components/BodyMap.jsx', () => ({ default: () => null, BodyMapLegend: () => null }))
vi.mock('../components/progress/ProgressRoom.jsx', () => ({ default: () => <div data-testid="progress-room" /> }))

globalThis.IS_REACT_ACT_ENVIRONMENT = true
const day = n => { const t = Date.now() - n * 86400000; return { t, d: new Date(t).toISOString().slice(0, 10) } }
const workout = n => { const { t, d } = day(n); return { id: 'w' + n, d, start: t, end: t + 3600000, name: 'Push',
  entries: [{ id: '0025', target: { id: '0025', sets: 1, reps: 5 }, sets: [{ w: 60 + n, r: 5, done: true }] }] } }
let root, host
afterEach(() => { act(() => root.unmount()); host.remove(); mocks.user = null; mocks.config = null; window.history.replaceState(null, '', '#/') })
function mountAs(user, config) {
  mocks.user = user; mocks.config = config
  mocks.S = { body: 'male', effort: 'rir', unit: 'kg', targetW: null, bodyweight: [], routines: [], exWeights: {},
    workouts: [workout(9), workout(6), workout(3), workout(1)] }
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
  act(() => root.render(<Stats />))
}

describe('the Week streak card in the Stats overview', () => {
  it('is shown outside the members build, with How streaks work', () => {
    mountAs(null, null)
    expect(host.querySelector('[data-streak-card]')).toBeTruthy()
    expect(host.textContent).toContain('Week streak')
    expect(host.textContent).toContain('How streaks work')
  })

  it('is not shown to a member, who has the daily streak in the Progress room', () => {
    mountAs({ id: 'u1', name: 'Member' }, { ptdMode: true })
    expect(host.querySelector('[data-testid="progress-room"]')).toBeTruthy()
    expect(host.querySelector('[data-streak-card]')).toBeNull()
    expect(host.textContent).not.toContain('Week streak')
    expect(host.textContent).not.toContain('How streaks work')
    // Deep openGym analytics stay collapsed by default for PTD members, and still omit Week streak when opened
    const toggle = host.querySelector('.progress-deep-toggle')
    expect(toggle).toBeTruthy()
    act(() => toggle.click())
    expect(host.querySelector('[data-streak-card]')).toBeNull()
    expect([...host.querySelectorAll('.kpis .tile .l')].map(e => e.textContent)).toContain('Workouts')
  })
})
