import { describe, expect, it, vi } from 'vitest'
import { resolveBackPath, backLabelFor, goBack } from './back-target.js'
import { notePath } from './nav.js'

describe('back-target', () => {
  it('prefers explicit loc.state.from when different from current pathname', () => {
    expect(resolveBackPath({ loc: { pathname: '/coach', state: { from: '/home' } }, fallback: '/plan' })).toBe('/home')
    expect(resolveBackPath({ loc: { pathname: '/coach', state: { from: '/food' } }, fallback: '/home' })).toBe('/food')
  })

  it('ignores self-pointing, external, or protocol-relative loc.state.from and falls back cleanly', () => {
    expect(resolveBackPath({ loc: { pathname: '/coach', state: { from: '/coach' } }, fallback: '/home' })).toBe('/home')
    expect(resolveBackPath({ loc: { pathname: '/coach', state: { from: 'https://evil.com' } }, fallback: '/home' })).toBe('/home')
    expect(resolveBackPath({ loc: { pathname: '/coach', state: { from: '//localhost/foo' } }, fallback: '/home' })).toBe('/home')
  })

  it('returns iOS room labels for known routes and Back otherwise', () => {
    expect(backLabelFor('/home')).toBe('Today')
    expect(backLabelFor('/food')).toBe('Food')
    expect(backLabelFor('/plan')).toBe('Train')
    expect(backLabelFor('/stats')).toBe('Progress')
    expect(backLabelFor('/settings/account')).toBe('Settings')
    expect(backLabelFor('/unknown')).toBe('Back')
  })

  it('unwinds history via nav(-1) when pathBefore matches target even with state.from, else jumps directly', () => {
    const origHistory = globalThis.history
    try {
      globalThis.history = { state: { idx: 0 } }
      notePath('/food')
      globalThis.history = { state: { idx: 1 } }
      const navPop = vi.fn()
      goBack(navPop, { loc: { pathname: '/coach', state: { from: '/food' } }, fallback: '/home' })
      expect(navPop).toHaveBeenCalledWith(-1)

      const navJump = vi.fn()
      goBack(navJump, { loc: { pathname: '/coach', state: { from: '/stats' } }, fallback: '/home' })
      expect(navJump).toHaveBeenCalledWith('/stats')
    } finally {
      globalThis.history = origHistory
    }
  })
})
