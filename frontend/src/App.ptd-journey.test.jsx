// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App.jsx'
import { DEF, useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { api } from './lib/api.js'

vi.mock('./lib/api.js', async original => ({ ...(await original()), api: vi.fn(), beacon: vi.fn() }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const copy = data => JSON.parse(JSON.stringify(data))
const config = { ptdMode: true, signed_in: true, coach: { enabled: true } }
const member = { id: 'test-member', name: 'Sam' }
const plan = { id: 'plan-one', kind: 'create', bundle: {
  opengym_plan: 1, name: 'Week one', summary: 'Your first week', customEx: [],
  week: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(day => [day, 'source-routine'])),
  routines: [{ id: 'source-routine', name: 'First session', ex: [{ id: '0001', mode: 'reps', sets: 1, reps: 5 }] }]
} }
let host, root, server, rev, pending, failSync, requested
const snapshot = () => JSON.parse(localStorage.getItem('gym_state_v1'))
const btn = label => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === label)
const waitFor = async fn => {
  for (let i = 0; i < 150 && !fn(); i++) await act(async () => { await new Promise(r => setTimeout(r, 20)) })
  expect(fn(), document.body.textContent.slice(-2000)).toBeTruthy()
  return fn()
}
const press = async label => {
  const el = await waitFor(() => typeof label === 'function' ? label() : btn(label))
  await act(async () => { el.click() })
}
const render = async () => {
  host = document.createElement('div'); document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root.render(<App />) })
}
const quit = async () => { await act(async () => { root.unmount() }); host.remove() }
beforeEach(() => {
  localStorage.clear()
  server = { ...copy(DEF), modules: { coach: false }, weighIn: false }
  rev = 1; pending = null; failSync = false; requested = []
  useUI.setState({ sheets: [], timer: null, work: null })
  window.location.hash = '#/home'
  useStore.setState({ S: copy(server), config, ready: true, user: member, boot: async () => {}, needsMobileOnboarding: false, permSteps: false })
  api.mockImplementation(async (path, options = {}) => {
    if (path === '/api/config') return config
    if (path === '/api/me') return { user: member }
    if (path === '/api/data') {
      if (failSync) throw new Error('offline')
      if (options.method === 'PUT') { server = JSON.parse(options.body).state; rev++ }
      return { state: copy(server), rev }
    }
    if (path === '/api/coach/disclosure') return { provider: 'compatible', host: 'localhost', categories: ['profile', 'training'] }
    if (path === '/api/coach/status') return { pending, job: null }
    if (path === '/api/coach/plan') {
      expect(server.coach.profile.goal).toBe('muscle')
      expect(server.coach.consent.agreedAt).toBeTruthy()
      pending = plan
      return { job: { id: 'new-plan' } }
    }
    if (path === '/api/coach/pending/resolve') { pending = null; return {} }
    if (path === '/api/coach/debrief') {
      const body = JSON.parse(options.body)
      const workout = server.workouts.find(w => w.id === body.workoutId)
      expect(workout).toBeTruthy()
      expect(body.exactWorkout).toBe(true)
      requested.push(workout.id)
      pending = { id: 'read-workout', kind: 'debrief', summary: 'You finished your first session.', workout }
      return { job: { id: 'new-debrief' } }
    }
    return {}
  })
})
afterEach(async () => { await quit(); localStorage.clear(); vi.clearAllMocks() })

it('lets a new member defer consent and resume from Home', async () => {
  await render()
  await waitFor(() => document.querySelector('h1')?.textContent === 'A plan built around you')
  expect(snapshot()?.coach?.consent?.agreedAt).toBeFalsy()
  await press('Continue')
  await press('Not now')
  await waitFor(() => btn('Build my plan'))
  expect(snapshot().coach.intakeDeferred).toBe(true)
  expect(snapshot().modules.coach).toBe(true)
  expect(document.querySelector('.tour')).toBeNull()
  await press('Build my plan')
  await press('Continue')
  await waitFor(() => btn('I understand, let’s go'))
})

it('resumes persisted intake, imports a real routine, runs the session and reviews the saved ID', async () => {
  await render()
  await press('Continue')
  await press('I understand, let’s go')
  await press(() => [...document.querySelectorAll('.ob-choice')].find(el => el.textContent.includes('Build muscle')))
  await press('Continue')
  const note = 'Carry my hiking pack for an hour'
  const field = await waitFor(() => document.querySelector('textarea[aria-labelledby="intake-motivation"]'))
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(field, note)
    field.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(snapshot().coach.intakeDraft).toMatchObject({ step: 'motivation', answers: { goal: 'muscle', notes: note } })
  await quit()
  useStore.setState({ S: snapshot() })
  window.location.hash = '#/home'
  await render()
  await waitFor(() => document.querySelector('textarea')?.value === note)
  await press('Continue')
  await waitFor(() => document.querySelector('.ob-eyebrow')?.textContent === 'Experience')
  await press(() => [...document.querySelectorAll('.ob-choice')].find(el => el.textContent.includes('Training regularly')))
  for (let i = 0; i < 6; i++) await press('Continue')
  await waitFor(() => document.querySelector('h1')?.textContent === 'Review your answers')
  expect(document.querySelector('.intake-review').textContent).toContain(note)
  expect(api.mock.calls.filter(([path]) => path === '/api/coach/plan')).toHaveLength(0)
  await press(() => document.querySelector('[aria-label="Edit · Days per week"]'))
  await press(() => [...document.querySelectorAll('.ob-day')].find(el => el.textContent === '4'))
  await press('Continue')
  await press('Build my plan')
  await press('Import this plan')
  await waitFor(() => btn('Start First session'))
  const imported = snapshot()
  expect(imported.coach.intakeDraft).toBeUndefined()
  expect(server.coach.profile).toMatchObject({ goal: 'muscle', daysPerWeek: 4, notes: note })
  expect(api.mock.calls.filter(([path]) => path === '/api/coach/plan')).toHaveLength(1)
  expect(imported.coach.log.at(-1).routineIds).toEqual([imported.routines[0].id])
  expect(imported.routines[0].id).not.toBe('source-routine')
  await press('Start First session')
  await waitFor(() => useStore.getState().S.active)
  const workoutId = useStore.getState().S.active.id
  expect(useStore.getState().S.active.routineIds).toEqual([imported.routines[0].id])
  await press(() => document.querySelector('[aria-label="Set 1 done"]'))
  expect(useStore.getState().S.active.entries[0].sets[0].done).toBe(true)
  await press('Finish')
  await press(() => [...document.querySelectorAll('button,[role="button"]')].find(el => el.textContent.trim() === 'Finish and save'))
  await waitFor(() => btn('Review this workout'))
  expect(snapshot().workouts.at(-1).id).toBe(workoutId)
  failSync = true
  await press('Review this workout')
  await waitFor(() => !!btn('Review this workout') && !btn('Review this workout').disabled)
  expect(requested).toEqual([])
  failSync = false
  await press('Review this workout')
  await waitFor(() => document.body.textContent.includes('You finished your first session.'))
  expect(requested).toEqual([workoutId])
  await press(() => document.querySelector('[aria-label="More"]'))
  await press(() => [...document.querySelectorAll('[role="button"],button')].find(el => el.textContent.includes('Undo the last Coach changes') && el.classList.contains('lrow')))
  await press('Undo')
  expect(snapshot().routines).toEqual([])
  expect(snapshot().workouts.at(-1)).toMatchObject({ id: workoutId, entries: [{ sets: [{ done: true }] }] })
  expect(snapshot().coach.log.at(-1).kind).toBe('revert')
})

it('keeps a returning member on Home with one Coach entry', async () => {
  const s = { ...copy(server), workouts: [{ id: 'past', d: '2026-01-08', entries: [] }] }
  useStore.setState({ S: s })
  await render()
  await waitFor(() => btn('Open Coach'))
  expect(window.location.hash).toBe('#/home')
  expect(btn('Load starter plan')).toBeUndefined()
})
