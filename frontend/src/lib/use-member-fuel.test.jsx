// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { it, expect, vi } from 'vitest'
import { useMemberFuel } from './use-member-fuel.js'
import { api } from './api.js'

vi.mock('./api.js', () => ({ api: vi.fn() }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true

it('clears nutrition immediately on account switch and discards a stale session or response', async () => {
  const host = document.createElement('div')
  const root = createRoot(host)
  const requests = []
  api.mockImplementation(() => new Promise(resolve => requests.push(resolve)))
  function Fuel({ memberId }) {
    const [fuel] = useMemberFuel(memberId)
    return <span>{fuel?.days['2026-11-29']?.kcal ?? fuel?.status ?? 'loading'}</span>
  }
  const render = memberId => act(async () => root.render(<Fuel memberId={memberId} />))
  const data = (memberId, kcal) => ({ memberId, linked: true, days: [{ date: '2026-11-29', kcal }] })
  try {
    await render('a')
    await act(async () => requests.shift()(data('a', 365)))
    expect(host.textContent).toBe('365')
    await act(async () => window.dispatchEvent(new Event('focus')))
    await render('b')
    expect(host.textContent).toBe('loading')
    await act(async () => requests.shift()(data('a', 500)))
    expect(host.textContent).toBe('loading')
    await act(async () => requests.shift()(data('a', 600)))
    expect(host.textContent).toBe('unavailable')
    await act(async () => window.dispatchEvent(new Event('focus')))
    await act(async () => requests.shift()(data('b', 612)))
    expect(host.textContent).toBe('612')
  } finally {
    await act(async () => root.unmount())
  }
})
