import { describe, expect, it, vi } from 'vitest'
import { resolveBackPath, backLabelFor, goBack } from './back-target.js'

describe('back-target', () => {
  it('prefers explicit loc.state.from when different from current pathname', () => {
    expect(resolveBackPath({ loc: { pathname: '/coach', state: { from: '/home' } }, fallback: '/plan' })).toBe('/home')
    expect(resolveBackPath({ loc: { pathname: '/coach', state: { from: '/food' } }, fallback: '/home' })).toBe('/food')
  })

  it('ignores self-pointing or malformed loc.state.from and falls back cleanly', () => {
    expect(resolveBackPath({ loc: { pathname: '/coach', state: { from: '/coach' } }, fallback: '/home' })).toBe('/home')
    expect(resolveBackPath({ loc: { pathname: '/coach', state: { from: 'https://evil.com' } }, fallback: '/home' })).toBe('/home')
  })

  it('returns iOS room labels for known routes and Back otherwise', () => {
    expect(backLabelFor('/home')).toBe('Today')
    expect(backLabelFor('/food')).toBe('Food')
    expect(backLabelFor('/plan')).toBe('Train')
    expect(backLabelFor('/stats')).toBe('Progress')
    expect(backLabelFor('/settings/account')).toBe('Settings')
    expect(backLabelFor('/unknown')).toBe('Back')
  })

  it('navigates directly to the resolved target when state.from is provided', () => {
    const nav = vi.fn()
    goBack(nav, { loc: { pathname: '/coach', state: { from: '/food' } }, fallback: '/home' })
    expect(nav).toHaveBeenCalledWith('/food')
  })
})
