// @vitest-environment happy-dom
// The blueprint screen shows the member their daily calories and macros. The Food room has to
// count against the same numbers, so they go to the food service when the member moves on from
// that screen. A food service that cannot be reached never holds onboarding up.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const api = vi.hoisted(() => ({ setMemberTargets: null }))
vi.mock('../../lib/api.js', () => ({ setMemberTargets: (...a) => api.setMemberTargets(...a) }))
// No loader to sit through: the build screen is ready at once, as it is with reduced motion.
vi.mock('./bits.jsx', async orig => ({ ...(await orig()), reduceMotion: () => true }))
vi.mock('../ParticleBurst.jsx', () => ({ default: () => null }))

import PostBuild from './PostBuild.jsx'
import { computeBlueprint } from '../../lib/onboarding-v2.js'

const BODY = { sex: 'male', age: 35, heightCm: 170, weightKg: 77.5 }
const PROFILE = { goal: 'fatloss', daysPerWeek: 3 }
const M = { ...BODY, name: 'Fresh', coach: 'maya', tier: 30 }

let host, root
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })
const settle = async () => { for (let i = 0; i < 4; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
const primary = () => host.querySelector('.ob-foot button')
const tap = el => act(() => el.click())
const step = () => host.querySelector('[data-intake-step]').getAttribute('data-intake-step')
const mount = async () => {
  act(() => root.render(<PostBuild m={M} saveM={() => {}} profile={PROFILE} config={{}} onDone={() => {}} />))
  await settle()
  tap(primary())
  expect(step()).toBe('blueprint')
}

describe('the blueprint and the Food room', () => {
  it('sends the daily targets the member saw to the food service when they move on', async () => {
    api.setMemberTargets = vi.fn(async () => ({ ok: true }))
    await mount()
    const bp = computeBlueprint({ ...BODY, ...PROFILE })
    tap(primary())
    await settle()
    expect(api.setMemberTargets).toHaveBeenCalledTimes(1)
    expect(api.setMemberTargets).toHaveBeenCalledWith({ kcal: bp.kcal, protein_g: bp.protein_g, carbs_g: bp.carbs_g, fat_g: bp.fat_g })
    expect(step()).toBe('aha')
  })

  it('sends the edited numbers, not the first estimate', async () => {
    api.setMemberTargets = vi.fn(async () => ({ ok: true }))
    await mount()
    const bp = computeBlueprint({ ...BODY, ...PROFILE })
    tap(host.querySelector('[aria-label="More: Daily calories"]'))
    tap(primary())
    await settle()
    const sent = api.setMemberTargets.mock.calls[0][0]
    expect(sent.kcal).toBeGreaterThan(bp.kcal)
    expect(sent.kcal).toBe(sent.protein_g * 4 + sent.carbs_g * 4 + sent.fat_g * 9)
  })

  it('goes on when the food service cannot be reached', async () => {
    api.setMemberTargets = vi.fn(async () => { throw new Error('offline') })
    await mount()
    tap(primary())
    await settle()
    expect(api.setMemberTargets).toHaveBeenCalledTimes(1)
    expect(step()).toBe('aha')
  })
})
