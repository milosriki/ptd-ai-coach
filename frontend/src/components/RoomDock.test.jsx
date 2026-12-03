// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mocks = vi.hoisted(() => {
  const state = { S: { active: null }, user: { id: 'u1' }, config: { ptdMode: true } }
  state.snapshot = () => ({ S: state.S, user: state.user, config: state.config, isGuest: () => false })
  return state
})
vi.mock('../store/useStore.js', () => {
  const useStore = selector => selector(mocks.snapshot())
  useStore.getState = mocks.snapshot
  return { useStore }
})
vi.mock('./SyncBanner.jsx', () => ({ useConnectionTrouble: () => false }))
vi.mock('../lib/scroll-top.js', () => ({ retapTab: vi.fn() }))

import RoomDock, { QUICK_LOG } from './RoomDock.jsx'
import TabBar from './TabBar.jsx'
import { retapTab } from '../lib/scroll-top.js'

let host, root, where, whereState
const Where = () => { const l = useLocation(); where = l.pathname + l.search; whereState = l.state; return null }
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); mocks.S = { active: null } })
afterEach(() => { act(() => root.unmount()); host.remove(); vi.clearAllMocks() })
const mount = (at = '/home', el = <RoomDock />) => act(() => root.render(<MemoryRouter initialEntries={[at]}>{el}<Where /></MemoryRouter>))
const tabs = () => [...host.querySelectorAll('.roomdock-tab')]
const tab = name => tabs().find(b => b.textContent === name)
const click = el => act(() => el.click())

describe('RoomDock', () => {
  it('shows the four rooms around the center Coach button, current one marked', () => {
    mount('/stats')
    expect(tabs().map(b => b.textContent)).toEqual(['Today', 'Train', 'Food', 'Progress'])
    expect(tab('Progress').getAttribute('aria-current')).toBe('page')
    expect(tab('Today').getAttribute('aria-current')).toBeNull()
    expect(host.querySelector('.roomdock-coach')).not.toBeNull()
  })

  it('tapping the center Coach button opens /coach carrying state.from so Back returns here', () => {
    mount('/food')
    click(host.querySelector('.roomdock-coach'))
    expect(where).toBe('/coach')
    expect(whereState).toEqual({ from: '/food' })
  })

  it('lights the room a deeper screen belongs to', () => {
    mount('/settings/look')
    expect(tab('Today').className).toContain('on')
  })

  it('moves between rooms, and takes you to the top when you tap the room you are in', () => {
    mount('/home')
    click(tab('Food'))
    expect(where).toBe('/food')
    click(tab('Food'))
    expect(retapTab).toHaveBeenCalledWith('/food')
  })

  it('opens the four meal-log items when Today asks via ptd:quicklog, and closes on Escape', () => {
    mount('/home')
    act(() => { window.dispatchEvent(new CustomEvent('ptd:quicklog')) })
    const items = [...host.querySelectorAll('[role="menuitem"]')]
    expect(items.map(b => b.textContent)).toEqual(['Photo scan', 'Voice meal', 'Barcode', 'Fridge ideas'])
    expect(QUICK_LOG.map(q => q.id)).toEqual(['photo', 'voice', 'barcode', 'fridge'])
    act(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
    expect(host.querySelector('[role="menu"]')).toBeNull()
    act(() => { window.dispatchEvent(new CustomEvent('ptd:quicklog')) })
    click([...host.querySelectorAll('[role="menuitem"]')][2])
    expect(where).toBe('/food?log=barcode')
    expect(host.querySelector('[role="menu"]')).toBeNull()
  })

  it('a running session shows its clock on Train and leads back to it', () => {
    mocks.S = { active: { start: Date.now() - 65000, name: 'Upper' } }
    mount('/home')
    const train = tab('Train') || tabs()[1]
    expect(train.getAttribute('aria-label')).toBe('Resume')
    expect(train.querySelector('.tab-time')).not.toBeNull()
    click(train)
    expect(where).toBe('/workout')
  })

  it('a saved workout open in the editor is not a running session', () => {
    mocks.S = { active: { start: Date.now(), editingWorkoutId: 'w1' } }
    mount('/home')
    expect(tabs()[1].textContent).toBe('Train')
  })
})

describe('TabBar for a member', () => {
  it('is the room dock, not the five tabs', () => {
    mount('/home', <TabBar onStart={() => {}} onPick={() => {}} />)
    expect(host.querySelector('#tabbar.roomdock')).not.toBeNull()
    expect(host.querySelector('[data-tour="start"]')).toBeNull()
  })
  it('stays the five tabs for everyone else', () => {
    mocks.config = { ptdMode: false }
    mocks.S = { active: null, routines: [], workouts: [], week: {}, dayPlan: {} }
    mount('/home', <TabBar onStart={() => {}} onPick={() => {}} />)
    expect(host.querySelector('#tabbar.roomdock')).toBeNull()
    expect(host.querySelector('[data-tour="start"]')).not.toBeNull()
    mocks.config = { ptdMode: true }
  })
})
