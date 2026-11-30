// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: {}, user: { id: 'u1', name: 'Milos Vukovic' }, config: { ptdMode: true } }
  state.update = mut => { const next = structuredClone(state.S); mut(next); state.S = next }
  state.snapshot = () => ({ S: state.S, user: state.user, config: state.config, ready: state.ready, update: state.update })
  return state
})
vi.mock('../../store/useStore.js', () => {
  const useStore = selector => selector(mocks.snapshot())
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('../../lib/format.js', async orig => ({ ...(await orig()), todayISO: () => '2026-11-30' }))
vi.mock('../../today-room.css', () => ({}))

import TodayRoom from './TodayRoom.jsx'

let host, root, where
const Where = () => { const l = useLocation(); where = l.pathname + l.search; return null }
beforeEach(() => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  document.documentElement.dataset.theme = 'light'
  mocks.S = { workouts: [] }; mocks.ready = true
})
afterEach(() => { act(() => root.unmount()); host.remove(); delete document.documentElement.dataset.theme })
const fuel = { days: { '2026-11-30': { kcal: 800, protein: 60, target: { kcal: 2200, protein: 165 }, logged: true } } }
const mount = (props = {}) => act(() => root.render(<MemoryRouter initialEntries={['/home']}>
  <TodayRoom fuel={null} tally={{ done: 1, planned: 4 }} session="Upper power" onStart={() => {}} coachAction={<button>Open Coach</button>} {...props} /><Where />
</MemoryRouter>))
const rings = () => [...host.querySelectorAll('.today-ring-col')].map(el => el.textContent)

describe('TodayRoom', () => {
  it('greets by first name and shows a new member 0 days with 2 shields', () => {
    mount()
    expect(host.querySelector('h1').textContent).toMatch(/^Good (morning|afternoon|evening), Milos$/)
    const pill = host.querySelector('.today-top .ptd-pill')
    expect(pill.textContent).toBe('0d2')
    expect(pill.getAttribute('aria-label')).toBe('0 day streak, 2 shields')
  })

  it('draws the three rings from real figures and leaves an unknown one empty', () => {
    mount({ fuel })
    const [f, s, r] = rings()
    expect(f).toContain('1,400')
    expect(f).toContain('kcal left')
    expect(s).toContain('1/4')
    expect(r).toContain('set below')
    expect(host.textContent).toContain('105 g of protein to go today.')
    expect(host.textContent).toContain('Upper power is up next when you are ready.')
  })

  it('says so when there are no meals, without a made-up number', () => {
    mount()
    expect(rings()[0]).toContain('no meals yet')
    expect(host.textContent).toContain('No meals logged yet today.')
    expect(host.textContent).not.toMatch(/1,832/)
  })

  it('keeps the one way into the Coach it is given, beside Scan meal', () => {
    mount()
    const actions = [...host.querySelectorAll('.today-coach-actions button')].map(b => b.textContent)
    expect(actions).toEqual(['Open Coach', 'Scan meal'])
    act(() => host.querySelectorAll('.today-coach-actions button')[1].click())
    expect(where).toBe('/food?log=photo')
  })

  it('cycles the atmosphere: sky, apricot, evening teal', () => {
    mount()
    const btn = () => host.querySelector('.today-flavor')
    expect(btn().getAttribute('aria-label')).toBe('Atmosphere: Sunlit sky. Change')
    act(() => btn().click())
    expect(mocks.S).toMatchObject({ theme: 'light', ptdFlavor: 'apricot' })
    mount()
    act(() => btn().click())
    expect(mocks.S.theme).toBe('dark')
  })

  it('lets the member pick the coach persona', () => {
    mount()
    act(() => host.querySelector('.today-avatar').click())
    const marcus = [...host.querySelectorAll('.today-coach')].find(b => b.textContent.includes('Coach Marcus'))
    act(() => marcus.click())
    expect(mocks.S.ptdCoach).toBe('marcus')
  })

  it('Sync plan saves today\'s readiness, sets the session length and opens the Train room', () => {
    mount()
    act(() => host.querySelector('.today-sync').click())
    expect(mocks.S.ptdTier).toBe(30)
    expect(mocks.S.ptdReadiness).toEqual({ d: '2026-11-30', v: 1 })
    expect(mocks.S.ptdSyncAsk).toEqual({ d: '2026-11-30', minutes: 30 })
    expect(where).toBe('/plan')
  })

  it('the meal card asks the dock for the quick-log menu', () => {
    const heard = vi.fn()
    window.addEventListener('ptd:quicklog', heard)
    mount()
    act(() => host.querySelector('.today-cta.coral').click())
    expect(heard).toHaveBeenCalledTimes(1)
    window.removeEventListener('ptd:quicklog', heard)
  })
  // The day-1 mission (lib/ptd-today.js firstMission): for a member who has logged nothing yet.
  const mission = () => host.querySelector('[data-mission]')
  const missionSteps = () => [...host.querySelectorAll('[data-mission] button')]

  it('gives a member with no workout and no meal the day-1 mission, as the first card', () => {
    mount()
    expect(mission()).toBeTruthy()
    expect(host.querySelector('.ptd-card')).toBe(mission())
    expect(missionSteps().map(b => b.textContent)).toEqual(['Log your first meal to get a score', 'Do your first session'])
    expect(missionSteps().map(b => b.dataset.done)).toEqual(['false', 'false'])
    // remembered, so the card stays for the second step once the first is done
    expect(mocks.S.ptdMission).toBe('2026-11-30')
  })

  it('the two steps go to Food and to Train', () => {
    mount()
    act(() => missionSteps()[0].click())
    expect(where).toBe('/food')
    act(() => missionSteps()[1].click())
    expect(where).toBe('/plan')
  })

  it('ticks the meal step once a meal is logged and keeps the session step open', () => {
    mocks.S = { workouts: [], ptdMission: '2026-11-29' }
    mount({ fuel })
    expect(missionSteps().map(b => b.dataset.done)).toEqual(['true', 'false'])
    expect(missionSteps()[0].textContent).toBe('Log your first meal to get a scoreDone')
    expect(missionSteps()[1].textContent).toBe('Do your first session')
  })

  it('ticks the session step once a workout is logged and keeps the meal step open', () => {
    mocks.S = { workouts: [{ id: 'w1', d: '2026-11-30', entries: [] }], ptdMission: '2026-11-29' }
    mount()
    expect(missionSteps().map(b => b.dataset.done)).toEqual(['false', 'true'])
  })

  it('takes the mission away when both are done', () => {
    mocks.S = { workouts: [{ id: 'w1', d: '2026-11-30', entries: [] }], ptdFoodDays: ['2026-11-29'], ptdMission: '2026-11-29' }
    mount()
    expect(mission()).toBeNull()
    expect(host.textContent).not.toContain('Do your first session')
  })

  it('does not start it for a member who already trains, or before the profile has loaded', () => {
    mocks.S = { workouts: [{ id: 'w1', d: '2026-11-20', entries: [] }] }
    mount()
    expect(mission()).toBeNull()
    expect(mocks.S.ptdMission).toBeUndefined()
    act(() => root.unmount()); root = createRoot(host)
    mocks.S = { workouts: [] }; mocks.ready = false
    mount()
    expect(mission()).toBeNull()
    expect(mocks.S.ptdMission).toBeUndefined()
  })

  it('heads the readiness card with a name that fits any hour', () => {
    mount()
    expect(host.querySelector('.today-ready .today-eye-s').textContent).toBe('READINESS')
    expect(host.querySelector('.today-ready').textContent).not.toMatch(/morning/i)
  })
})
