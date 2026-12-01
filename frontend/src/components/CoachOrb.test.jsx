// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CoachOrb from './CoachOrb.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let host, root
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })
const mount = el => act(() => root.render(el))

describe('CoachOrb', () => {
  it('is decoration when it does nothing: hidden from a screen reader', () => {
    mount(<CoachOrb />)
    expect(host.querySelector('.ptd-orb').getAttribute('aria-hidden')).toBe('true')
    expect(host.querySelector('button')).toBeNull()
  })

  it('is a named button when it can be tapped, and ripples', () => {
    const onTap = vi.fn()
    mount(<CoachOrb onTap={onTap} label="Ask Coach Maya" colors={['#ffb085', '#de6969']} />)
    const b = host.querySelector('button')
    expect(b.getAttribute('aria-label')).toBe('Ask Coach Maya')
    expect(b.style.getPropertyValue('--orb-a')).toBe('#ffb085')
    act(() => b.click())
    expect(onTap).toHaveBeenCalledTimes(1)
    expect(host.querySelector('.orb-ripple')).not.toBeNull()
  })

  it('can be drawn without a face', () => {
    mount(<CoachOrb face={false} />)
    expect(host.querySelector('.orb-face')).toBeNull()
  })
})
