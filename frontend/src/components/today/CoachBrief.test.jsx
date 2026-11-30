// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: {}, user: null, config: null, api: null, consent: true }
  state.snapshot = () => ({ S: state.S, user: state.user, config: state.config })
  return state
})
vi.mock('../../store/useStore.js', () => {
  const useStore = selector => selector(mocks.snapshot())
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('../../lib/format.js', async orig => ({ ...(await orig()), todayISO: () => '2026-12-01' }))
vi.mock('../../lib/api.js', () => ({ api: (...a) => mocks.api(...a) }))
vi.mock('../../lib/coach-consent.js', async orig => ({ ...(await orig()), hasAiConsent: async () => mocks.consent }))

import CoachBrief, { _resetCoachBrief } from './CoachBrief.jsx'

const FALLBACK = ['No meals logged yet today. A photo takes a few seconds.', 'Upper power is up next when you are ready.']
const ANSWER = { d: '2026-12-01', lines: ['{name}, bench press leads today.', 'You are 40 g short on protein.'] }
const flush = () => act(async () => { for (let i = 0; i < 4; i++) await new Promise(r => setTimeout(r, 20)) })

let host, root, calls
beforeEach(() => {
  _resetCoachBrief()
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  mocks.S = { coach: { consent: { agreedAt: '2026-11-01T00:00:00Z' } }, ptdCoach: 'maya' }
  mocks.user = { id: 'u1', name: 'Milos Vukovic' }
  mocks.config = { ptdMode: true, coach: { enabled: true } }
  mocks.consent = true
  calls = []
  mocks.api = async (path, opts) => {
    calls.push([path, opts])
    if (path === '/api/coach/disclosure') return { provider: 'openai', host: 'api.openai.com' }
    return ANSWER
  }
})
afterEach(() => { act(() => root.unmount()); host.remove() })
const mount = () => act(() => root.render(<CoachBrief fallback={FALLBACK} />))
const briefCalls = () => calls.filter(([p]) => p === '/api/coach/brief')

describe('CoachBrief', () => {
  it("shows the fixed sentences while it waits, then the coach's lines with the written label", async () => {
    let release
    mocks.api = async path => path === '/api/coach/disclosure'
      ? { provider: 'openai', host: 'api.openai.com' }
      : new Promise(r => { release = () => r(ANSWER); calls.push([path]) })
    mount()
    expect(host.querySelector('p').textContent).toBe(FALLBACK.join(' '))
    expect(host.querySelector('.today-brief-by')).toBeNull()
    expect(host.querySelector('.spinner, [aria-busy="true"]')).toBeNull()
    await flush()
    release()
    await flush()
    expect(host.querySelector('p').textContent).toBe('Milos, bench press leads today. You are 40 g short on protein.')
    expect(host.querySelector('.today-brief-by').textContent).toMatch(/^Written (this morning|today)$/)
  })

  it('asks the server once with the local date, and not again on the next open that day', async () => {
    mount()
    await flush()
    expect(briefCalls()).toHaveLength(1)
    const [, opts] = briefCalls()[0]
    expect(opts.method).toBe('POST')
    expect(JSON.parse(opts.body).d).toBe('2026-12-01')
    act(() => root.unmount())
    root = createRoot(host)
    mount()
    await flush()
    expect(briefCalls()).toHaveLength(1)
    expect(host.querySelector('p').textContent).toContain('Milos, bench press leads today.')
  })

  it('keeps the fixed sentences on any error', async () => {
    mocks.api = async path => { if (path === '/api/coach/disclosure') return { provider: 'openai', host: 'api.openai.com' }; throw new Error('503') }
    mount()
    await flush()
    expect(host.querySelector('p').textContent).toBe(FALLBACK.join(' '))
    expect(host.querySelector('.today-brief-by')).toBeNull()
  })

  it('keeps the fixed sentences when the server has no brief for today', async () => {
    mocks.api = async path => path === '/api/coach/disclosure' ? { provider: 'openai', host: 'api.openai.com' } : { d: '2026-12-01', lines: null }
    mount()
    await flush()
    expect(host.querySelector('p').textContent).toBe(FALLBACK.join(' '))
  })

  it('never asks for a profile that is not a PTD member, with the Coach off, without consent, or without the device yes', async () => {
    for (const set of [
      () => { mocks.config = { coach: { enabled: true } } },
      () => { mocks.config = { ptdMode: true, coach: { enabled: false } } },
      () => { mocks.S = { coach: {} } },
      () => { mocks.consent = false },
    ]) {
      _resetCoachBrief()
      mocks.config = { ptdMode: true, coach: { enabled: true } }
      mocks.S = { coach: { consent: { agreedAt: '2026-11-01T00:00:00Z' } } }
      mocks.consent = true
      set()
      act(() => root.unmount()); root = createRoot(host)
      mount()
      await flush()
      expect(briefCalls()).toHaveLength(0)
      expect(host.querySelector('p').textContent).toBe(FALLBACK.join(' '))
    }
  })
})
