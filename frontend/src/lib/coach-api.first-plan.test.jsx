// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const m = vi.hoisted(() => {
  const st = { S: {}, user: { id: 'u1' }, config: { ptdMode: true, coach: { enabled: true } }, calls: [], toasts: [], status: null }
  st.update = fn => { const next = structuredClone(st.S); fn(next); st.S = next; st.listeners.forEach(l => l()) }
  st.listeners = new Set()
  return st
})
vi.mock('../store/useStore.js', async () => {
  const { useSyncExternalStore } = await import('react')
  const snap = () => ({ S: m.S, user: m.user, config: m.config, update: m.update })
  const useStore = sel => useSyncExternalStore(cb => { m.listeners.add(cb); return () => m.listeners.delete(cb) }, () => sel(snap()))
  useStore.getState = snap
  return { useStore }
})
vi.mock('../store/useUI.js', () => {
  const s = { toast: (msg, opts) => m.toasts.push({ msg, opts }) }
  const useUI = sel => sel(s); useUI.getState = () => s
  return { useUI }
})
vi.mock('./api.js', () => ({
  api: async (path, init) => {
    m.calls.push({ path, body: init?.body ? JSON.parse(init.body) : null })
    if (path === '/api/coach/status') return m.status
    return { ok: true }
  }
}))

import { useFirstPlanAutoApply, deviceId } from './coach-api.js'

const plan = { opengym_plan: 1, name: 'Coach plan', summary: 'p', week: { 1: 'x1' },
  routines: [{ id: 'x1', name: 'A', emoji: '💪', ex: [{ id: '0001', sets: 3, reps: 10, mode: 'reps' }] }], customEx: [] }
const Watch = () => { useFirstPlanAutoApply(); return null }
let host, root
const flush = async (until = () => false) => { for (let i = 0; i < 500 && !until(); i++) await act(async () => { await new Promise(r => setTimeout(r, 10)) }) }

beforeEach(() => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  m.calls = []; m.toasts = []
  m.S = { routines: [], week: {}, workouts: [], ptdCoach: 'maya', coach: { log: [], chat: [], snapshots: [], firstPlan: { job: 'job1', device: deviceId(), at: 1 } } }
})
afterEach(() => { act(() => root.unmount()); host.remove() })

describe('the first plan goes in by itself', () => {
  it('applies the ready plan, tells the server which proposal, and the toast Undo takes it out', async () => {
    m.status = { job: null, pending: { id: 'job1', kind: 'create', bundle: plan, iteration: 1 }, last: { id: 'job1', outcome: 'ready' } }
    act(() => root.render(<Watch />))
    await flush(() => m.toasts.length > 0)
    expect(m.S.routines).toHaveLength(1)
    expect(m.S.coach.firstPlan.applied).toBe('job1')
    expect(m.calls.find(c => c.path === '/api/coach/pending/resolve').body).toEqual({ accepted: ['plan'], proposalId: 'job1' })
    expect(m.toasts[0].msg).toBe('Coach Maya set up your plan')
    act(() => m.toasts[0].opts.onAction())
    expect(m.S.routines).toHaveLength(0)
  })

  it('a failed build stops the watch, and another phone never applies it', async () => {
    m.status = { job: null, pending: null, last: { id: 'job1', outcome: 'failed' } }
    act(() => root.render(<Watch />))
    await flush(() => m.S.coach.firstPlan.failed)
    expect(m.S.coach.firstPlan.failed).toBe(true)
    expect(m.S.routines).toHaveLength(0)

    m.S = { ...m.S, coach: { ...m.S.coach, firstPlan: { job: 'job1', device: 'someone-else' } } }
    m.status = { job: null, pending: { id: 'job1', kind: 'create', bundle: plan }, last: null }
    m.calls = []
    act(() => m.listeners.forEach(l => l()))
    let ticks = 0
    await flush(() => ++ticks > 20)
    expect(m.calls.filter(c => c.path === '/api/coach/status')).toHaveLength(0)
    expect(m.S.routines).toHaveLength(0)
  })
})
