import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ROOMS, liveSession, roomOf, roomTheme, roomThemeColor } from './rooms.js'

describe('roomOf', () => {
  it('names the room of each tab', () => {
    expect(roomOf('/home')).toBe('today')
    expect(roomOf('/food')).toBe('food')
    expect(roomOf('/plan')).toBe('train')
    expect(roomOf('/library')).toBe('train')
    expect(roomOf('/stats')).toBe('progress')
  })

  it('keeps a screen in the room it is opened from', () => {
    expect(roomOf('/plan/r/abc')).toBe('train')
    expect(roomOf('/settings/look')).toBe('today')
    expect(roomOf('/coach/intake')).toBe('today')
    expect(roomOf('/history')).toBe('progress')
    expect(roomOf('/progress-photos')).toBe('progress')
  })

  it('the workout screen is the dark studio only while a session runs', () => {
    expect(roomOf('/workout')).toBe('train')
    expect(roomOf('/workout', { live: true })).toBe('ladder')
    expect(roomOf('/home', { live: true })).toBe('today')
  })

  it('falls back to Today for a route it does not know, and for none', () => {
    expect(roomOf('/nowhere')).toBe('today')
    expect(roomOf('')).toBe('today')
    expect(roomOf(undefined)).toBe('today')
  })

  it('only ever answers with a room the stylesheet draws', () => {
    for (const p of ['/home', '/food', '/plan', '/workout', '/stats', '/x']) {
      expect(ROOMS).toContain(roomOf(p))
      expect(ROOMS).toContain(roomOf(p, { live: true }))
    }
  })
})

describe('liveSession', () => {
  it('is a running session, not an edit of a saved one or one logged afterwards', () => {
    expect(liveSession(null)).toBe(false)
    expect(liveSession({ start: 1 })).toBe(true)
    expect(liveSession({ start: 1, editingWorkoutId: 'w1' })).toBe(false)
    expect(liveSession({ start: 1, backfill: true })).toBe(false)
  })
})

describe('roomTheme and roomThemeColor', () => {
  it('holds the studio at dark in either theme', () => {
    expect(roomTheme('ladder', 'light')).toBe('dark')
    expect(roomTheme('ladder', 'dark')).toBe('dark')
    expect(roomTheme('food', 'light')).toBe('light')
    expect(roomTheme('today', 'dark')).toBe('dark')
  })

  it('gives every room a bar colour in both themes, and a plain one with no room', () => {
    for (const room of ROOMS) for (const theme of ['light', 'dark']) expect(roomThemeColor(room, theme)).toMatch(/^#[0-9a-f]{6}$/)
    expect(roomThemeColor(undefined, 'light')).toBe('#f8f8fd')
    expect(roomThemeColor(undefined, 'dark')).toBe('#0c2332')
    expect(roomThemeColor('ladder', 'light')).toBe('#0c0e14')
  })

  it('matches the --bg each room sets in index.css', () => {
    const css = readFileSync(resolve(process.cwd(), 'src', 'index.css'), 'utf8')
    const bgOf = sel => css.slice(css.indexOf(sel)).match(/--bg:(#[0-9a-f]{6})/)?.[1]
    for (const room of ['today', 'food', 'train', 'progress']) {
      expect(bgOf(`:root[data-theme="light"][data-accent="brand"][data-room="${room}"]{`), room + ' light').toBe(roomThemeColor(room, 'light'))
    }
    for (const room of ['food', 'train', 'progress', 'ladder']) {
      expect(bgOf(`:root[data-accent="brand"][data-room="${room}"]{`), room + ' dark').toBe(roomThemeColor(room, 'dark'))
    }
  })
})

describe('the room stylesheet', () => {
  const css = readFileSync(resolve(process.cwd(), 'src', 'index.css'), 'utf8')
  const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] }
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

  it('carries none of the retired cobalt', () => {
    expect(css).not.toMatch(/#1d42d8|#2563eb|#3363ff/i)
  })

  it('daylight: plum ink and the violet link ink read at 4.5:1 or better on every canvas stop', () => {
    for (const room of ['today', 'food', 'train', 'progress']) {
      const head = `:root[data-theme="light"][data-accent="brand"][data-room="${room}"]{`
      const body = css.slice(css.indexOf(head), css.indexOf('}', css.indexOf(head)))
      for (const k of ['a', 'b', 'c']) {
        const stop = body.match(new RegExp(`--room-${k}:(#[0-9a-f]{6})`))[1]
        expect(ratio('#1e1a24', stop), `${room} ${k} ink`).toBeGreaterThanOrEqual(4.5)
        expect(ratio('#4a2fcb', stop), `${room} ${k} link`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('evening: white and the ice link ink read at 4.5:1 or better on every canvas stop and card', () => {
    for (const room of ['today', 'food', 'train', 'progress', 'ladder']) {
      const head = `:root[data-accent="brand"][data-room="${room}"]{`
      const body = css.slice(css.indexOf(head), css.indexOf('}', css.indexOf(head)))
      const fills = [...body.matchAll(/--(?:room-[abc]|surface(?:-[23])?|bg(?:-el)?):(#[0-9a-f]{6})/g)].map(m => m[1])
      expect(fills.length, room).toBeGreaterThanOrEqual(3)
      for (const fill of fills) {
        expect(ratio('#ffffff', fill), `${room} ${fill} label`).toBeGreaterThanOrEqual(4.5)
        expect(ratio('#8ce0ff', fill), `${room} ${fill} link`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('the studio call to action keeps its dark label at 4.5:1 on solar gold', () => {
    expect(ratio('#1e1a24', '#f5b042')).toBeGreaterThanOrEqual(4.5)
  })
})
