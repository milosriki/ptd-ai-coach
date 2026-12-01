// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: {}, user: null, config: null, timer: null, listeners: new Set(), opened: [] }
  state.snapshot = () => ({ S: state.S, user: state.user, config: state.config })
  return state
})
vi.mock('../../store/useStore.js', () => {
  const useStore = selector => selector(mocks.snapshot())
  useStore.getState = mocks.snapshot
  useStore.subscribe = fn => { mocks.listeners.add(fn); return () => mocks.listeners.delete(fn) }
  return { useStore }
})
vi.mock('../../store/useUI.js', () => ({ useUI: selector => selector({ timer: mocks.timer }) }))
vi.mock('../ParticleBurst.jsx', () => ({ default: ({ burstKey, count, origin }) => <i data-burst={burstKey} data-count={count} data-x={origin.x.toFixed(2)} data-y={origin.y.toFixed(2)} /> }))
vi.mock('../Recap.jsx', () => ({ workoutCelebrationSheet: id => mocks.opened.push(id) }))
vi.mock('../../train-hub.css', () => ({}))

import StudioHeader, { RestDial, StudioBurstLayer, StudioStage, finishedWorkout, fireStudioBurst } from './StudioHeader.jsx'
import { todayISO } from '../../lib/format.js'

const set = (w, r, done = false) => ({ w, r, done })
const session = (more = {}) => ({
  name: 'Push day', start: 1000, cur: 0,
  entries: [{ id: '0025', sets: [set(80, 8, true), set(80, 8), set(80, 8)] }, { id: '0091', sets: [set(40, 10), set(40, 10)] }],
  ...more,
})
const fresh = (more = {}) => ({ workouts: [], unit: 'kg', active: session(), ptdCoach: 'marcus', ...more })

let host, root
beforeEach(() => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  mocks.S = fresh(); mocks.user = { id: 'u1', name: 'Milos Vukovic' }; mocks.timer = null; mocks.listeners.clear(); mocks.opened = []
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.useRealTimers() })
const mount = el => act(() => root.render(el))
const q = sel => host.querySelector(sel)

describe('StudioHeader', () => {
  it('greets by first name beside the chosen coach, and counts the sets done', () => {
    mount(<StudioHeader />)
    expect(q('.studio-greet b').textContent).toMatch(/^Good (morning|afternoon|evening), Milos$/)
    expect(q('.studio-greet span').textContent).toBe('1 of 5 sets done')
    expect(q('.studio-top img').getAttribute('src')).toContain('brand/coach_marcus.jpg')
    expect(q('.studio-hero').style.backgroundImage).toContain('brand/ptd_gym_hero.jpg')
  })

  it('shows the week as seven circles, gold for a day that was trained', () => {
    mocks.S = fresh({ workouts: [{ id: 'w0', d: todayISO(), start: 5, entries: [] }] })
    mount(<StudioHeader />)
    expect(host.querySelectorAll('.studio-week span').length).toBe(7)
    expect(host.querySelectorAll('.studio-week span.done').length).toBe(1)
    expect(q('.studio-week span.done').className).toContain('today')
  })

  it('names what is next and how many sets are left on it', () => {
    mount(<StudioHeader />)
    expect(q('.studio-cue').textContent).toContain('Up next')
    expect(q('.studio-cue').textContent).toContain('2 sets to go')
    mocks.S = fresh({ active: session({ entries: [{ id: '0025', sets: [set(80, 8, true), set(80, 8)] }] }) })
    mount(<StudioHeader />)
    expect(q('.studio-cue').textContent).toContain('Last set')
  })

  it('says so when every set is done', () => {
    mocks.S = fresh({ active: session({ entries: [{ id: '0025', sets: [set(80, 8, true)] }] }) })
    mount(<StudioHeader />)
    expect(q('.studio-cue').textContent).toContain('All sets done')
  })

  it('draws nothing without a session', () => {
    mocks.S = fresh({ active: null })
    mount(<StudioHeader />)
    expect(q('.studio-hero')).toBeNull()
  })

  it('shows the rest as a dial with the next set\'s load beside it', () => {
    mocks.timer = { left: 28, total: 60, endsAt: Date.now() + 28000, forIdx: 0 }
    mount(<StudioHeader />)
    expect(q('.studio-dial')).not.toBeNull()
    expect(q('.dial-time').textContent).toBe('0:28')
    expect(q('.dial-load').textContent).toContain('80 kg')
    expect(q('.dial-load small').textContent).toBe('8 reps')
    expect(host.querySelectorAll('.dial-tick').length).toBe(36)
  })
})

describe('RestDial', () => {
  it('is not drawn with no rest running, or once the rest is over', () => {
    mount(<RestDial timer={null} />)
    expect(q('.studio-dial')).toBeNull()
    mount(<RestDial timer={{ left: 0, total: 60, endsAt: 1, ready: true }} />)
    expect(q('.studio-dial')).toBeNull()
  })

  it('holds its time while paused, and lights the ticks for what is left', () => {
    mount(<RestDial timer={{ left: 90, total: 120, endsAt: Date.now() - 5000, paused: true }} />)
    expect(q('.dial-time').textContent).toBe('1:30')
    expect(host.querySelectorAll('.dial-tick.on').length).toBe(27)
    expect(q('.studio-dial').getAttribute('role')).toBe('timer')
  })
})

describe('the spark layer', () => {
  it('fires where the last tap landed, with 18 sparks, and does nothing when not mounted', () => {
    fireStudioBurst()   // no layer: nothing to throw
    mount(<StudioBurstLayer />)
    expect(q('[data-burst]')).toBeNull()
    Object.defineProperty(window, 'innerWidth', { value: 400, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true })
    act(() => { document.dispatchEvent(new window.MouseEvent('pointerdown', { clientX: 340, clientY: 200, bubbles: true })) })
    act(() => fireStudioBurst())
    expect(q('[data-burst]').getAttribute('data-count')).toBe('18')
    expect(q('[data-burst]').getAttribute('data-x')).toBe(((340 + 60) / 520).toFixed(2))
    expect(q('[data-burst]').getAttribute('data-y')).toBe(((200 + 60) / 920).toFixed(2))
    const first = q('[data-burst]').getAttribute('data-burst')
    act(() => fireStudioBurst(44))
    expect(q('[data-burst]').getAttribute('data-burst')).not.toBe(first)
    expect(q('[data-burst]').getAttribute('data-count')).toBe('44')
    expect(q('.studio-burst-layer').getAttribute('aria-hidden')).toBe('true')
  })
})

describe('the finish', () => {
  const live = { S: { active: { start: 1 }, workouts: [{ id: 'a' }] } }
  it('is a live session that ends as one new saved workout', () => {
    expect(finishedWorkout(live, { S: { active: null, workouts: [{ id: 'a' }, { id: 'b' }] } })).toEqual({ id: 'b' })
  })
  it('is not a discard, an edit of a saved workout, one logged afterwards or a session still running', () => {
    expect(finishedWorkout(live, { S: { active: null, workouts: [{ id: 'a' }] } })).toBeNull()
    expect(finishedWorkout({ S: { active: { start: 1, editingWorkoutId: 'a' }, workouts: [{ id: 'a' }] } }, { S: { active: null, workouts: [{ id: 'a' }, { id: 'b' }] } })).toBeNull()
    expect(finishedWorkout({ S: { active: { start: 1, backfill: true }, workouts: [] } }, { S: { active: null, workouts: [{ id: 'b' }] } })).toBeNull()
    expect(finishedWorkout(live, { S: { active: { start: 1 }, workouts: [{ id: 'a' }, { id: 'b' }] } })).toBeNull()
    expect(finishedWorkout({ S: { active: null, workouts: [] } }, { S: { active: null, workouts: [{ id: 'b' }] } })).toBeNull()
  })
  it('opens the celebration card for that workout, after the app\'s own summary', () => {
    vi.useFakeTimers()
    mount(<StudioStage />)
    expect(mocks.listeners.size).toBe(1)
    for (const fn of mocks.listeners) fn({ S: { active: null, workouts: [{ id: 'a' }, { id: 'b' }] } }, live)
    expect(mocks.opened).toEqual([])
    vi.runAllTimers()
    expect(mocks.opened).toEqual(['b'])
  })
})
