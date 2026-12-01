// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: {}, user: null }
  state.snapshot = () => ({
    S: state.S, user: state.user,
    update: mut => { const next = structuredClone(state.S); mut(next); state.S = next; state.rerender?.() },
  })
  return state
})
vi.mock('../store/useStore.js', () => {
  const useStore = selector => selector(mocks.snapshot())
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('./ParticleBurst.jsx', () => ({ default: ({ burstKey, count }) => <i data-burst={burstKey ? 'on' : 'off'} data-count={count} /> }))
vi.mock('../train-hub.css', () => ({}))

import { WorkoutCelebration } from './Recap.jsx'

const set = (w, r) => ({ w, r, done: true })
const workout = () => ({ id: 'w1', d: '2026-11-30', start: 1, name: 'Push day', entries: [{ id: '0025', sets: [set(80, 8), set(80, 8), set(80, 8)] }] })
const entriesBefore = JSON.stringify(workout().entries)

let host, root, close
beforeEach(() => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  mocks.S = { workouts: [workout()], unit: 'kg', bodyweight: [], weekStart: 1, exWeights: {} }
  close = vi.fn()
  mocks.rerender = () => root.render(<WorkoutCelebration workoutId="w1" close={close} />)
})
afterEach(() => { mocks.rerender = null; act(() => root.unmount()); host.remove() })
const draw = () => act(() => mocks.rerender())
const q = sel => host.querySelector(sel)
const btn = text => [...host.querySelectorAll('.wc-effort-row button')].find(b => b.textContent === text)

describe('WorkoutCelebration', () => {
  it('bursts 44 sparks and sums the session up: volume, sets, streak weeks', () => {
    draw()
    expect(q('[data-burst]').getAttribute('data-burst')).toBe('on')
    expect(q('[data-burst]').getAttribute('data-count')).toBe('44')
    expect(q('h3').textContent).toBe('Workout complete')
    const tiles = [...host.querySelectorAll('.wc-tile b')].map(b => b.textContent.replace(/[⁦-⁩]/g, ''))
    expect(tiles[0]).toBe('1,920 kg')
    expect(tiles[1]).toBe('3')
  })

  it('asks how it felt with four answers, none chosen', () => {
    draw()
    expect([...host.querySelectorAll('.wc-effort-row button')].map(b => b.textContent)).toEqual(['Easy', 'Just right', 'Hard', 'Max effort'])
    expect(q('.wc-suggest')).toBeNull()
  })

  it('records the answer on the workout, shows the suggestion, and changes no set', () => {
    draw()
    act(() => btn('Easy').click())
    expect(mocks.S.workouts[0].ptdEffort).toBe('easy')
    expect(JSON.stringify(mocks.S.workouts[0].entries)).toBe(entriesBefore)
    expect(mocks.S.exWeights).toEqual({})
    expect(q('.wc-suggest').textContent).toContain('2.5 kg more')
    expect(q('.wc-suggest').textContent).toContain('Your progression rule still decides.')
    expect(btn('Easy').getAttribute('aria-pressed')).toBe('true')
    act(() => btn('Max effort').click())
    expect(mocks.S.workouts[0].ptdEffort).toBe('max')
    expect(q('.wc-suggest').textContent).toContain('take 2.5 kg off')
    act(() => btn('Hard').click())
    expect(q('.wc-suggest').textContent).toContain('hold the same loads')
  })

  it('speaks in pounds to a profile in pounds', () => {
    mocks.S.unit = 'lb'
    draw()
    act(() => btn('Easy').click())
    expect(q('.wc-suggest').textContent).toContain('5 lb more')
  })

  it('Done closes it, and a workout that is gone draws nothing', () => {
    draw()
    act(() => [...host.querySelectorAll('button')].find(b => b.textContent === 'Done').click())
    expect(close).toHaveBeenCalled()
    mocks.S = { ...mocks.S, workouts: [] }
    draw()
    expect(q('[data-testid="workout-celebration"]')).toBeNull()
  })
})
