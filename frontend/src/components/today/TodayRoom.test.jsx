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
  mocks.S = { workouts: [] }; mocks.ready = true; mocks.user = { id: 'u1', name: 'Milos Vukovic' }
})
afterEach(() => { act(() => root.unmount()); host.remove(); delete document.documentElement.dataset.theme })
const fuel = { days: { '2026-11-30': { kcal: 800, protein: 60, target: { kcal: 2200, protein: 165 }, logged: true } } }
const mount = (props = {}) => act(() => root.render(<MemoryRouter initialEntries={['/home']}>
  <TodayRoom fuel={null} tally={{ done: 1, planned: 4 }} session="Upper power" onStart={() => {}} coachAction={<button>Open Coach</button>} {...props} /><Where />
</MemoryRouter>))
const rings = () => [...host.querySelectorAll('.today-ring-col')].map(el => el.textContent)

describe('TodayRoom', () => {
  it('the brief card shows the chosen coach\'s face, not an orb', () => {
    mocks.S = { workouts: [], ptdCoach: 'marcus' }
    mount()
    const face = host.querySelector('.today-coach-card img.coach-face')
    expect(face?.getAttribute('src')).toMatch(/coach_marcus\.jpg$/)
    expect(host.querySelector('.today-coach-card .ptd-orb')).toBeNull()
  })

  it('greets by first name and shows a new member 0 days with 2 shields', () => {
    mount()
    expect(host.querySelector('h1').textContent).toMatch(/^Good (morning|afternoon|evening), Milos$/)
    const pill = host.querySelector('.today-top .ptd-pill')
    expect(pill.textContent).toBe('0d2')
    expect(pill.getAttribute('aria-label')).toBe('0 day streak, 2 shields')
  })

  // A restored day (lib/ptd-restore.js) counts here as it does in Progress: no shield is spent on it.
  it('reads the streak with the restored days, as the Progress room does', () => {
    const days = ['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-30']
    const workouts = days.map(d => ({ id: d, d, entries: [] }))
    const label = () => host.querySelector('.today-top .ptd-pill').getAttribute('aria-label')
    mocks.S = { workouts }
    mount()
    const missed = label()
    mocks.S = { workouts, ptdRestores: [{ day: '2026-11-29', on: '2026-11-30' }] }
    mount()
    const restored = label()
    expect(restored).not.toBe(missed)
    const shields = s => Number(s.match(/(\d+) shields?/)[1])
    expect(shields(restored)).toBe(shields(missed) + 1)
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

  // The PTD pick (lib/ptd-meal-pick.js): from the foods the member likes, never one they cannot eat.
  const meal = () => host.querySelector('.today-meal')
  it('keeps the fixed chicken bowl for a member with no liked foods saved', () => {
    mount()
    expect(meal().querySelector('h2').textContent).toBe('Dubai grill chicken bowl')
    expect(meal().querySelector('img').getAttribute('src')).toMatch(/meal_chicken_bowl\.jpg$/)
  })

  it('picks from the liked foods, with no made-up numbers, and without a photo that is not of it', () => {
    mocks.S = { workouts: [], ptdLikedFoods: ['lamb'] }
    mount()
    expect(meal().querySelector('h2').textContent).toBe('Lamb kofta with rice')
    expect(meal().querySelector('p').textContent).toBe('Spiced lamb kofta, saffron rice and a tomato salad.')
    expect(meal().querySelector('img')).toBeNull()
    expect(meal().textContent).not.toMatch(/\d|kcal/)
    expect(meal().querySelector('.ptd-pill').textContent).toBe('PTD pick')
  })

  it('never offers a meal the diet rules out', () => {
    mocks.S = { workouts: [], ptdLikedFoods: ['chicken'], ptdDiet: 'vegan' }
    mount()
    expect(meal().textContent).not.toMatch(/chicken/i)
  })

  // The comeback card (lib/ptd-today.js comebackFor): after three quiet days, in the mission's place.
  const comeback = () => host.querySelector('[data-comeback]')
  const quiet = () => ({ workouts: [{ id: 'w1', d: '2026-11-26', entries: [] }], ptdMission: '2026-11-25' })

  it('welcomes a member back after three quiet days, as the first card and in place of the mission', () => {
    mocks.S = quiet()
    mount({ session: 'Upper power' })
    expect(comeback()).toBeTruthy()
    expect(host.querySelector('.ptd-card')).toBe(comeback())
    expect(mission()).toBeNull()
    expect(comeback().querySelector('h2').textContent).toBe('Good to see you, Milos.')
    expect(comeback().textContent).toContain('Nothing to catch up on. Your plan moved with you.')
    expect(comeback().textContent).toContain('Today is one short session and one meal photo. That is all.')
    expect(comeback().textContent).not.toMatch(/miss|behind|fail|lost/i)
  })

  it('says it without a name when there is none', () => {
    mocks.S = quiet(); mocks.user = { id: 'u1', name: '' }
    mount()
    expect(comeback().querySelector('h2').textContent).toBe('Good to see you.')
  })

  it('its rows and buttons open Train, the Food scan and the Coach', () => {
    mocks.S = quiet()
    mount()
    const rows = [...comeback().querySelectorAll('.today-comeback-row')]
    expect(rows).toHaveLength(2)
    act(() => rows[0].click()); expect(where).toBe('/plan')
    act(() => rows[1].click()); expect(where).toBe('/food?log=photo')
    const main = [...comeback().querySelectorAll('button')].find(b => b.textContent === 'Start small today')
    act(() => main.click()); expect(where).toBe('/plan')
    const change = [...comeback().querySelectorAll('button')].find(b => b.textContent === 'Change my plan')
    act(() => change.click()); expect(where).toBe('/coach')
  })

  it('is put away for today when dismissed', () => {
    mocks.S = quiet()
    mount()
    act(() => comeback().querySelector('.today-card-x').click())
    expect(mocks.S.ptdComebackDismissed).toBe('2026-11-30')
    expect(comeback()).toBeNull()
  })

  it('is not shown after two quiet days, or once something is logged today', () => {
    mocks.S = { workouts: [{ id: 'w1', d: '2026-11-27', entries: [] }] }
    mount()
    expect(comeback()).toBeNull()
    mocks.S = quiet()
    mount({ fuel })
    expect(comeback()).toBeNull()
  })

  // One new thing per stage (lib/ptd-today.js stageFor).
  const stage = () => host.querySelector('[data-stage]')
  const committed = (y, m, d) => new Date(y, m - 1, d, 9).getTime()

  it('introduces the first week on day 7, once, and opens Progress', () => {
    mocks.S = { workouts: [{ id: 'w1', d: '2026-11-29', entries: [] }], ptdCommitAt: committed(2026, 11, 23) }
    mount()
    expect(stage().textContent).toContain('Your first week is in. Your week in review is ready.')
    act(() => stage().querySelector('.today-stage-go').click())
    expect(where).toBe('/stats')
    expect(mocks.S.ptdStagesSeen).toEqual([7])
    mount()
    expect(stage()).toBeNull()
  })

  it('shows only the latest stage a member missed, and can be dismissed', () => {
    mocks.S = { workouts: [{ id: 'w1', d: '2026-11-29', entries: [] }], ptdCommitAt: committed(2026, 10, 31) }
    mount()
    expect(host.querySelectorAll('[data-stage]')).toHaveLength(1)
    expect(stage().textContent).toContain('One month. Compare your progress photos.')
    act(() => stage().querySelector('.today-card-x').click())
    expect(mocks.S.ptdStagesSeen).toEqual([7, 14, 30])
    expect(where).toBe('/home')
    expect(stage()).toBeNull()
  })

  // The progress photos screen belongs to the Body module: with it switched off the day-30 card
  // would open a screen that is not there, so it is skipped and seen.
  it('skips the progress photos card when the Body module is off', () => {
    mocks.S = { workouts: [{ id: 'w1', d: '2026-11-29', entries: [] }], ptdCommitAt: committed(2026, 10, 31), modules: { body: false } }
    mount()
    expect(stage()).toBeNull()
  })

  it('waits while the comeback card is up', () => {
    mocks.S = { ...quiet(), ptdCommitAt: committed(2026, 11, 16) }
    mount()
    expect(comeback()).toBeTruthy()
    expect(stage()).toBeNull()
  })
})

