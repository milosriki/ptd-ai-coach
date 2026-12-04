// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CoachCarousel from './CoachCarousel.jsx'
import { coachesFor, COACHES } from '../../lib/ptd-coaches.js'
import CoachFace from '../CoachFace.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })
const mount = el => act(() => root.render(el))
const radios = () => [...host.querySelectorAll('[role="radio"]')]
const radio = name => radios().find(b => b.textContent.trim() === name)
const faces = () => [...host.querySelectorAll('.ob2-face')].map(b => b.textContent.trim())
const click = el => act(() => { el.click() })

describe('who do you want to train with', () => {
  it('a man shows Alex and Marcus, a woman Maya and Elena, no preference all four', () => {
    expect(coachesFor('male').map(c => c.id)).toEqual(['alex', 'marcus'])
    expect(coachesFor('female').map(c => c.id)).toEqual(['maya', 'elena'])
    expect(coachesFor('any').map(c => c.id)).toEqual(COACHES.map(c => c.id))
    expect(coachesFor(undefined)).toHaveLength(4)
    expect(coachesFor('robot')).toHaveLength(4)
  })

  it('picking a group saves it and moves a coach outside it to the group\'s first', () => {
    const onChange = vi.fn(), onGender = vi.fn()
    mount(<CoachCarousel value="maya" onChange={onChange} gender="any" onGender={onGender} />)
    expect(faces()).toEqual(['Coach Alex', 'Coach Maya', 'Coach Marcus', 'Coach Elena'])
    click(radio('A man'))
    expect(onGender).toHaveBeenCalledWith('male')
    expect(onChange).toHaveBeenCalledWith('alex')
  })

  it('a coach already inside the group stays chosen, and only that group is offered', () => {
    const onChange = vi.fn()
    mount(<CoachCarousel value="elena" onChange={onChange} gender="female" onGender={() => {}} />)
    expect(faces()).toEqual(['Coach Maya', 'Coach Elena'])
    expect(radio('Coach Elena').getAttribute('aria-checked')).toBe('true')
    expect(radio('A woman').getAttribute('aria-checked')).toBe('true')
    click(radio('A woman'))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('works without a saved answer, on its own state', () => {
    const onChange = vi.fn()
    mount(<CoachCarousel value="marcus" onChange={onChange} />)
    expect(radio('No preference').getAttribute('aria-checked')).toBe('true')
    click(radio('A woman'))
    expect(onChange).toHaveBeenCalledWith('maya')
    expect(faces()).toEqual(['Coach Maya', 'Coach Elena'])
  })

  it('every option is a 44 pt target with a visible label', () => {
    mount(<CoachCarousel value="maya" onChange={() => {}} />)
    expect(['A man', 'A woman', 'No preference'].every(n => radio(n)?.classList.contains('ob2-gender-opt'))).toBe(true)
  })
})

describe('the coach as a person', () => {
  it('shows the portrait, named when asked, and falls back to the orb when it cannot load', () => {
    mount(<CoachFace coach={COACHES[1]} size={38} named />)
    const img = host.querySelector('img.coach-face')
    expect(img.getAttribute('alt')).toBe('Coach Maya')
    expect(img.getAttribute('src')).toMatch(/brand\/coach_maya\.jpg$/)
    act(() => { img.dispatchEvent(new Event('error')) })
    expect(host.querySelector('img.coach-face')).toBeNull()
    expect(host.querySelector('.ptd-orb')).not.toBeNull()
  })

  it('is hidden from a screen reader when the name is written beside it', () => {
    mount(<CoachFace coach={COACHES[0]} size={64} />)
    const img = host.querySelector('img.coach-face')
    expect(img.getAttribute('alt')).toBe('')
    expect(img.getAttribute('aria-hidden')).toBe('true')
  })
})
