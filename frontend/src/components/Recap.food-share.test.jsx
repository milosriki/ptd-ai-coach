// @vitest-environment happy-dom
// Your week's "Share as image": a member's food week adds one line to the picture; everyone else
// (and a member whose food service cannot be reached) gets the training picture exactly as before.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { RecapHomeCard } from './Recap.jsx'

const h = vi.hoisted(() => ({ api: null, render: null, words: [] }))
vi.mock('../lib/report-print.js', () => ({ printReport: vi.fn() }))
vi.mock('../lib/api.js', async orig => ({ ...(await orig()), api: (...a) => h.api(...a) }))
// The share sheet only hands over what it would draw; the picture's own drawing is lib/recap-card.test.js.
vi.mock('./ShareCard.jsx', () => ({ default: props => { h.render = props.render; return null } }))
vi.mock('../lib/recap-card.js', () => ({ recapCardImage: async words => { h.words.push(words); return null } }))

const BENCH = '0025'
const mounted = []
const render = el => {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  mounted.push(root)
  act(() => root.render(el))
  return host
}
const wk = d => ({ id: 'w' + d, d, start: new Date(d + 'T10:00:00').getTime(), end: new Date(d + 'T11:00:00').getTime(), prs: [BENCH], entries: [{ id: BENCH, target: { mode: 'reps' }, sets: [{ w: 100, r: 5, done: true }] }] })
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => { await Promise.resolve() }) }
const days = [
  { date: '2026-10-19', kcal: 1900, protein: 160, target: { kcal: 2000, protein: 150 }, logged: true },
  { date: '2026-10-20', kcal: 2100, protein: 120, target: { kcal: 2000, protein: 150 }, logged: true },
  { date: '2026-10-21', kcal: 0, protein: 0, target: { kcal: 2000, protein: 150 }, logged: false },
]

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-26T09:00:00'))   // a Monday
  useUI.setState({ sheets: [] })
  useStore.setState({ S: { ...structuredClone(DEF), weekStart: 1, workouts: [wk('2026-10-20'), wk('2026-10-22')] }, user: null, config: null })
  h.render = null
  h.words = []
})
afterEach(() => { act(() => { mounted.splice(0).forEach(r => r.unmount()) }); vi.useRealTimers() })

// Opens Your week, waits for the food answer, taps Share as image and draws the picture.
const sharedWords = async () => {
  const host = render(<RecapHomeCard S={useStore.getState().S} />)
  act(() => host.querySelector('.recap-card .tap-main').click())
  const sh = render(useUI.getState().sheets.at(-1).render(() => {}))
  await settle()
  act(() => [...sh.querySelectorAll('button')].find(b => b.textContent.includes('Share as image')).click())
  render(useUI.getState().sheets.at(-1).render(() => {}))
  await h.render({ format: 'story', style: 'dark' })
  return h.words.at(-1)
}

describe('the food week on the shared picture', () => {
  it('a member with a food week: one food line beside the training tiles', async () => {
    h.api = vi.fn(async () => ({ memberId: 'u1', linked: true, days }))
    useStore.setState({ user: { id: 'u1', name: 'Ana' }, config: { ptdMode: true } })
    const words = await sharedWords()
    expect(words.food).toBe('Food: 2 of 7 days logged, 1 at the protein goal')
    expect(words.tiles.map(x => x.value)).toEqual(['2', '1,000 kg', '2', '1'])
  })

  it('no food week (outside the members build, or the service unreachable): the picture\'s words are as before', async () => {
    h.api = vi.fn(async () => ({ memberId: 'u1', linked: true, days }))
    const outside = await sharedWords()
    expect(Object.keys(outside).sort()).toEqual(['dates', 'tiles', 'title', 'top'])
    expect(outside.food).toBeUndefined()

    act(() => { mounted.splice(0).forEach(r => r.unmount()) })
    useUI.setState({ sheets: [] })
    h.api = vi.fn(async () => { throw new Error('offline') })
    useStore.setState({ user: { id: 'u1', name: 'Ana' }, config: { ptdMode: true } })
    const unreachable = await sharedWords()
    expect(unreachable).toEqual(outside)
  })
})
