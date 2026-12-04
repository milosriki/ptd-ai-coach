// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: {}, user: null, config: null, fuel: null, nav: null, start: null, pick: null }
  state.snapshot = () => ({
    S: state.S, user: state.user, config: state.config,
    update: mut => { const next = structuredClone(state.S); mut(next); state.S = next; state.rerender?.() },
  })
  return state
})
vi.mock('../../store/useStore.js', () => {
  const useStore = selector => selector(mocks.snapshot())
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.nav }))
vi.mock('../../lib/use-member-fuel.js', () => ({ useMemberFuel: () => [mocks.fuel, () => {}] }))
vi.mock('../StartSheets.jsx', () => ({ startOrPreview: (...a) => mocks.start(...a), startPickerSheet: (...a) => mocks.pick(...a) }))
vi.mock('../Media.jsx', () => ({ Thumb: ({ ex }) => <i data-thumb={ex.id} /> }))
vi.mock('../BodyMap.jsx', () => ({ default: ({ onMuscle, selected }) => <button data-testid="bodymap" data-sel={(selected || []).join(',')} onClick={() => onMuscle?.('biceps')} /> }))
vi.mock('../../train-hub.css', () => ({}))

import TrainHub from './TrainHub.jsx'
import { todayISO } from '../../lib/format.js'

const BENCH = '0025', OHP = '0091', RAISE = '0178', PUSHDOWN = '0201', LEGEXT = '0585'
const slot = (id, sets = 4, reps = 8) => ({ id, sets, reps, weight: 0 })
const fresh = (more = {}) => ({
  routines: [{ id: 'r1', name: 'Push day', emoji: 'figureStrength', ex: [slot(BENCH), slot(OHP), slot(RAISE, 3, 12), slot(PUSHDOWN, 3, 12), slot(LEGEXT, 3, 12)] }],
  week: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [d, ['r1']])),
  dayPlan: {}, workouts: [], bodyweight: [], restSec: 90, unit: 'kg', body: 'male', activities: [], active: null, ...more,
})

let host, root
const draw = () => act(() => root.render(<TrainHub />))
beforeEach(() => {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  mocks.S = fresh(); mocks.user = { id: 'u1', name: 'Milos Vukovic' }; mocks.fuel = null
  mocks.nav = vi.fn(); mocks.start = vi.fn(); mocks.pick = vi.fn()
  mocks.rerender = () => root.render(<TrainHub />)
})
afterEach(() => { mocks.rerender = null; act(() => root.unmount()); host.remove() })
const q = sel => host.querySelector(sel)
const byText = (sel, text) => [...host.querySelectorAll(sel)].find(el => el.textContent.includes(text))
const tap = el => act(() => el.click())
const openAdapt = () => { const btn = q('.th-adapt-toggle'); if (btn && btn.getAttribute('aria-expanded') === 'false') tap(btn) }

describe('TrainHub', () => {
  it('greets by first name and shows today\'s session with its length and four thumbnails', () => {
    draw()
    expect(q('.th-ready').textContent).toBe('Get ready, Milos')
    expect(q('.th-hero h2').textContent).toBe('Push day')
    expect(byText('.th-hpill', 'Special for Milos')).toBeTruthy()
    expect(byText('.th-hpill', 'Full gym')).toBeTruthy()
    expect(Number(q('[data-testid="th-minutes"] strong').textContent)).toBeGreaterThan(20)
    expect(host.querySelectorAll('.th-thumbs [data-thumb]').length).toBe(4)
    expect(q('.th-live').textContent).toBe('Coach’s session for today')
  })

  it('draws the week as seven days with today marked', () => {
    draw()
    expect(host.querySelectorAll('.th-day').length).toBe(7)
    expect(host.querySelectorAll('.th-day.today').length).toBe(1)
  })

  it('the gold button starts today\'s plan the way Start does', () => {
    draw()
    tap(q('[data-testid="th-start"]'))
    expect(mocks.start).toHaveBeenCalledWith(['r1'])
    expect(q('[data-testid="th-start"]').textContent).toContain('Start workout now')
  })

  it('with a session running it resumes instead, and the adapter is locked', () => {
    mocks.S = fresh({ active: { name: 'Push day', start: 1, entries: [] } })
    draw()
    tap(q('[data-testid="th-start"]'))
    expect(mocks.nav).toHaveBeenCalledWith('/workout')
    expect(mocks.start).not.toHaveBeenCalled()
    openAdapt()
    for (const b of host.querySelectorAll('.th-tier, .th-chip, .th-region')) expect(b.disabled).toBe(true)
  })

  it('a tier tap adapts the plan for today and shows what changed', () => {
    draw()
    openAdapt()
    expect(q('[data-testid="th-diff"]')).toBeNull()
    tap(byText('.th-tier', 'Burst'))
    expect(mocks.S.ptdAdapt.day).toBe(todayISO())
    for (const s of mocks.S.routines[0].ex) expect(s.sets).toBeLessThanOrEqual(2)
    expect(q('[data-testid="th-diff"]').textContent).toContain('Adapted for today')
    expect(q('.th-diff-wrap').className).toContain('open')
    expect(byText('.th-tier', 'Burst').getAttribute('aria-pressed')).toBe('true')
  })

  it('Undo puts the plan back exactly', () => {
    const before = JSON.stringify(mocks.S.routines)
    draw()
    openAdapt()
    tap(byText('.th-chip', 'Bodyweight'))
    expect(JSON.stringify(mocks.S.routines)).not.toBe(before)
    expect(byText('.th-hpill', 'Hotel ready')).toBeTruthy()
    tap(q('.th-undo'))
    expect(JSON.stringify(mocks.S.routines)).toBe(before)
    expect(mocks.S.ptdAdapt).toBeUndefined()
    expect(q('[data-testid="th-diff"]')).toBeNull()
  })

  it('adapting is for today only: the session length and kit chosen in onboarding stay, and Undo shows them again', () => {
    mocks.S = fresh({ ptdTier: 30, ptdEquip: 'dumbbells' })
    draw()
    openAdapt()
    tap(byText('.th-tier', 'Burst'))
    tap(byText('.th-chip', 'Bodyweight'))
    expect(byText('.th-tier', 'Burst').getAttribute('aria-pressed')).toBe('true')
    expect(byText('.th-chip', 'Bodyweight').getAttribute('aria-pressed')).toBe('true')
    expect(mocks.S.ptdTier).toBe(30)
    expect(mocks.S.ptdEquip).toBe('dumbbells')
    tap(q('.th-undo'))
    expect(byText('.th-tier', 'Boost').getAttribute('aria-pressed')).toBe('true')
    expect(byText('.th-tier', 'Burst').getAttribute('aria-pressed')).toBe('false')
    expect(byText('.th-chip', 'Dumbbells').getAttribute('aria-pressed')).toBe('true')
    expect(byText('.th-chip', 'Bodyweight').getAttribute('aria-pressed')).toBe('false')
  })

  it('a sore part of the body leaves its lifts out, and a second tap brings them back', () => {
    draw()
    openAdapt()
    tap(byText('.th-region', 'Shoulders'))
    const ids = mocks.S.routines[0].ex.map(s => s.id)
    expect(ids).not.toContain(OHP)
    expect(ids).not.toContain(RAISE)
    expect(byText('.th-region', 'Shoulders').textContent).toContain('Sore')
    tap(byText('.th-region', 'Shoulders'))
    expect(mocks.S.routines[0].ex.map(s => s.id)).toContain(OHP)
  })

  it('the body map opens on request and a tapped muscle is marked sore', () => {
    draw()
    openAdapt()
    expect(q('[data-testid="bodymap"]')).toBeNull()
    tap(q('.th-maptoggle'))
    tap(q('[data-testid="bodymap"]'))
    expect(mocks.S.ptdAdapt.opts.excludedMuscles).toEqual(['biceps'])
    expect(q('[data-testid="bodymap"]').getAttribute('data-sel')).toBe('biceps')
    expect(q('.th-sore').textContent).toContain('Biceps')
  })

  it('shows the fuel strip only when the member\'s nutrition is there, and On pace only within target', () => {
    draw()
    expect(q('[data-testid="th-fuel"]')).toBeNull()
    mocks.fuel = { status: 'unlinked', days: {} }
    draw()
    expect(q('[data-testid="th-fuel"]')).toBeNull()
    mocks.fuel = { status: 'ready', days: { [todayISO()]: { kcal: 1832, protein: 165, target: { kcal: 2200, protein: 170 } } } }
    draw()
    expect(q('[data-testid="th-fuel"]').textContent).toContain('1,832 kcal')
    expect(byText('.th-hpill', 'On pace')).toBeTruthy()
    mocks.fuel = { status: 'ready', days: { [todayISO()]: { kcal: 2900, protein: 100, target: { kcal: 2200, protein: 170 } } } }
    draw()
    expect(q('[data-testid="th-fuel"]')).toBeTruthy()
    expect(byText('.th-hpill', 'On pace')).toBeUndefined()
  })

  it('reads the tier and kit onboarding chose as its defaults, without changing the plan', () => {
    mocks.S = fresh({ ptdTier: 30, ptdEquip: 'dumbbells' })
    const before = JSON.stringify(mocks.S.routines)
    draw()
    openAdapt()
    expect(byText('.th-tier', 'Boost').getAttribute('aria-pressed')).toBe('true')
    expect(byText('.th-chip', 'Dumbbells').getAttribute('aria-pressed')).toBe('true')
    expect(JSON.stringify(mocks.S.routines)).toBe(before)
  })

  it('shows the kit saved in onboarding on the card, for each of the three choices', () => {
    for (const [equip, label] of [['gym', 'Full gym'], ['dumbbells', 'Dumbbells'], ['bodyweight', 'Bodyweight']]) {
      mocks.S = fresh({ ptdEquip: equip })
      draw()
      openAdapt()
      expect(byText('.th-hpill', label)).toBeTruthy()
      expect(byText('.th-chip', label).getAttribute('aria-pressed')).toBe('true')
    }
  })

  // A Burst 20 member whose plan is three lifts of two sets: the estimate is honestly 13 minutes
  // (session-builder estimateMinutes: work, rest between sets, 90 s to change over). The card
  // names the tier beside the estimate so the 13 does not read as a mistake.
  it('names the tier beside the estimated minutes, so a short Burst 20 plan does not read as a mistake', () => {
    mocks.S = fresh({ ptdTier: 20, routines: [{ id: 'r1', name: 'Push day', emoji: 'figureStrength', ex: [slot(BENCH, 2, 5), slot(OHP, 2, 5), slot(LEGEXT, 2, 5)] }] })
    draw()
    expect(q('[data-testid="th-minutes"] strong').textContent).toBe('13')
    expect(q('[data-testid="th-tierline"]').textContent).toBe('Burst 20 session, about 13 min')
  })

  it('after a Burst 20 adaptation the card names the tier and the estimate of the trimmed session', () => {
    mocks.S = fresh({ routines: [{ id: 'r1', name: 'Push day', emoji: 'figureStrength', ex: [slot(BENCH, 5, 5), slot(OHP, 5, 5), slot(LEGEXT, 5, 5)] }] })
    draw()
    openAdapt()
    expect(q('[data-testid="th-tierline"]')).toBeNull()
    tap(byText('.th-tier', 'Burst'))
    expect(q('[data-testid="th-diff"]').textContent).toContain('about 13 min, was 31')
    expect(q('[data-testid="th-tierline"]').textContent).toBe('Burst 20 session, about 13 min')
    expect(mocks.S.ptdTier).toBeUndefined()
  })

  it('applies a Sync plan request from Today once, and clears it', () => {
    mocks.S = fresh({ ptdTier: 45, ptdSyncAsk: { d: todayISO(), minutes: 20 } })
    draw()
    expect(mocks.S.ptdSyncAsk).toBeUndefined()
    expect(mocks.S.ptdAdapt.opts.tierMinutes).toBe(20)
    expect(mocks.S.ptdTier).toBe(45)
    expect(q('[data-testid="th-diff"]')).toBeTruthy()
  })

  it('forgets a Sync plan request from another day without touching the plan', () => {
    mocks.S = fresh({ ptdSyncAsk: { d: '2020-01-01', minutes: 20 } })
    const before = JSON.stringify(mocks.S.routines)
    draw()
    expect(mocks.S.ptdSyncAsk).toBeUndefined()
    expect(JSON.stringify(mocks.S.routines)).toBe(before)
  })

  it('takes yesterday\'s adaptation back when the hub opens', () => {
    const S = fresh()
    const was = structuredClone(S.routines[0].ex)
    S.routines[0].ex = [slot(BENCH, 2)]
    S.ptdAdapt = { day: '2020-01-01', opts: { tierMinutes: 20, equipment: 'gym', excludedMuscles: [] }, snapshot: { day: '2020-01-01', routines: [{ id: 'r1', ex: was }] }, next: [{ id: 'r1', ex: [slot(BENCH, 2)] }] }
    mocks.S = S
    draw()
    expect(mocks.S.ptdAdapt).toBeUndefined()
    expect(mocks.S.routines[0].ex).toEqual(was)
  })

  it('on a rest day offers a workout to choose and no adapter', () => {
    mocks.S = fresh({ week: {} })
    draw()
    expect(q('.th-hero h2').textContent).toBe('Rest day')
    expect(q('.th-adapt')).toBeNull()
    tap(q('[data-testid="th-start"]'))
    expect(mocks.pick).toHaveBeenCalled()
  })
})
