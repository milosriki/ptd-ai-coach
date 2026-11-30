import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { COACHES, DEFAULT_COACH, coachOf, coachPortrait } from './ptd-coaches.js'

describe('the four coach personas', () => {
  it('are four, each with a portrait that ships with the app', () => {
    expect(COACHES.map(c => c.id)).toEqual(['alex', 'maya', 'marcus', 'elena'])
    for (const c of COACHES) expect(existsSync(resolve(process.cwd(), 'public', c.portrait)), c.portrait).toBe(true)
  })

  it('carry an orb pair and a three-stop aura as plain hex', () => {
    for (const c of COACHES) {
      expect(c.orb).toHaveLength(2)
      expect(c.aura).toHaveLength(3)
      for (const h of [...c.orb, ...c.aura, c.ink]) expect(h).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('speak plainly: no em dashes in any line a member reads', () => {
    for (const c of COACHES) for (const k of ['name', 'role', 'focus', 'tagline', 'quote']) expect(c[k]).not.toMatch(/[—–]/)
  })

  it('fall back to the default persona for an unknown id', () => {
    expect(coachOf('marcus').name).toBe('Coach Marcus')
    expect(coachOf('nobody').id).toBe(DEFAULT_COACH)
    expect(coachOf(undefined).id).toBe(DEFAULT_COACH)
  })

  it('address the portrait under the base path', () => {
    expect(coachPortrait(coachOf('alex'), '/')).toBe('/brand/coach_alex.jpg')
    expect(coachPortrait(coachOf('alex'), './')).toBe('./brand/coach_alex.jpg')
    expect(coachPortrait(coachOf('alex'), '/app')).toBe('/app/brand/coach_alex.jpg')
  })
})
