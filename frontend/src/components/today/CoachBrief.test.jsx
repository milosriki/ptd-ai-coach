// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: {}, user: null, config: null, api: null, consent: true, sheets: [], toasts: [] }
  state.snapshot = () => ({ S: state.S, user: state.user, config: state.config })
  return state
})
vi.mock('../../store/useStore.js', () => {
  const useStore = selector => selector(mocks.snapshot())
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('../../store/useUI.js', () => ({
  useUI: selector => selector({ openSheet: fn => mocks.sheets.push(fn), toast: m => mocks.toasts.push(m) })
}))
vi.mock('../../lib/format.js', async orig => ({ ...(await orig()), todayISO: () => '2026-12-01' }))
vi.mock('../../lib/api.js', () => ({ api: (...a) => mocks.api(...a) }))
vi.mock('../../lib/coach-consent.js', async orig => ({ ...(await orig()), hasAiConsent: async () => mocks.consent }))

import CoachBrief, { _resetCoachBrief, BRIEF_REQUEST_MS } from './CoachBrief.jsx'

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
  mocks.sheets = []; mocks.toasts = []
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
  it('waits out the server\'s 90 s model budget, and a failed request is asked again on the next open (PR #9 review)', async () => {
    mount()
    await flush()
    expect(briefCalls()[0][1].timeout).toBe(BRIEF_REQUEST_MS)
    expect(BRIEF_REQUEST_MS).toBeGreaterThan(90000)
    _resetCoachBrief()
    let fail = true
    mocks.api = async (path, opts) => {
      calls.push([path, opts])
      if (path === '/api/coach/disclosure') return { provider: 'openai', host: 'api.openai.com' }
      if (fail) throw Object.assign(new Error('The server did not answer in time.'), { code: 'timeout' })
      return ANSWER
    }
    calls = []
    act(() => root.unmount()); root = createRoot(host)
    mount()
    await flush()
    expect(host.querySelector('p').textContent).toBe(FALLBACK.join(' '))
    fail = false
    act(() => root.unmount()); root = createRoot(host)
    mount()
    await flush()
    expect(briefCalls()).toHaveLength(2)
    expect(host.querySelector('p').textContent).toContain('Milos, bench press leads today.')
  })

  it('a written brief carries the Copy / Report row, and a report goes to /api/coach/report (PR #9 review)', async () => {
    mount()
    await flush()
    const more = host.querySelector('.coach-meta button[aria-label="More reply actions"]')
    expect(more).not.toBeNull()
    act(() => more.click())
    expect(mocks.sheets).toHaveLength(1)
    const sheetHost = document.createElement('div'); document.body.appendChild(sheetHost)
    const sheetRoot = createRoot(sheetHost)
    act(() => sheetRoot.render(mocks.sheets[0](() => {})))
    expect(sheetHost.textContent).toContain('Copy reply')
    const report = [...sheetHost.querySelectorAll('button, [role="button"]')].find(b => b.textContent.includes('Report AI response'))
    act(() => report.click())
    expect(mocks.sheets).toHaveLength(2)
    act(() => sheetRoot.render(mocks.sheets[1](() => {})))
    act(() => [...sheetHost.querySelectorAll('[role="radio"]')][0].click())
    await act(async () => { sheetHost.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
    await flush()
    const sent = calls.find(([p]) => p === '/api/coach/report')
    expect(sent).toBeTruthy()
    const body = JSON.parse(sent[1].body)
    expect(body.messageId).toBe('brief-2026-12-01')
    expect(body.snippet).toContain('bench press leads today')
    expect(mocks.toasts).toContain('Flagged for review')
    expect(host.querySelector('.coach-flagged')).not.toBeNull()
    act(() => sheetRoot.unmount()); sheetHost.remove()
  })

  it('the fixed sentences are the app\'s own and carry no Coach row', async () => {
    mocks.api = async path => path === '/api/coach/disclosure' ? { provider: 'openai', host: 'api.openai.com' } : { d: '2026-12-01', lines: null }
    mount()
    await flush()
    expect(host.querySelector('.coach-meta')).toBeNull()
  })
})
