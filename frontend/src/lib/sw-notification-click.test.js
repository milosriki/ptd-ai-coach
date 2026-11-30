/* frontend/public/sw.js: a push opens the screen it is about.
 *
 * The server sends some pushes with the screen they are about (a meal reminder carries
 * url: '#/food', the missed-workout nudge '#/coach'). The worker keeps that on the notification
 * and, on a tap, brings the app forward on that screen: an open window is focused and moved to
 * the route, otherwise the app opens at it. Only the app's own hash routes ('#/...') are followed;
 * anything else is ignored and the tap opens the app as it always did. */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const handlers = {}
let shown

async function loadSW() {
  for (const k of Object.keys(handlers)) delete handlers[k]
  shown = []
  globalThis.self = {
    addEventListener: (type, fn) => { handlers[type] = fn },
    skipWaiting: () => {},
    clients: { claim: async () => {}, matchAll: async () => [], openWindow: vi.fn(async () => {}) },
    registration: { getNotifications: async () => [], showNotification: async (title, opts) => { shown.push({ title, opts }) }, pushManager: {} }
  }
  globalThis.location = { origin: 'https://gym.test', href: 'https://gym.test/sw.js' }
  globalThis.caches = { open: async () => ({}), keys: async () => [], match: async () => undefined }
  await import('../../public/sw.js?load=' + Math.random())
}
const fire = async (type, ev = {}) => {
  const e = { ...ev, waitUntil: p => { e._done = p } }
  handlers[type](e)
  if (e._done) await e._done
  return e
}
const push = payload => fire('push', { data: { json: () => payload, text: () => JSON.stringify(payload) } })
const tap = data => fire('notificationclick', { notification: { data, close: vi.fn() } })
const windowAt = url => ({ url, focus: vi.fn(async function () { return this }), navigate: vi.fn(async () => {}) })

beforeEach(() => { delete globalThis.self })

describe('sw.js keeps the screen a push is about', () => {
  it('a meal reminder carries #/food on its notification', async () => {
    await loadSW()
    await push({ title: 'Lunch', body: 'Lunch time. One photo and it is logged.', tag: 'meal', url: '#/food' })
    expect(shown).toHaveLength(1)
    expect(shown[0].opts.data).toEqual({ url: '#/food' })
    expect(shown[0].opts.tag).toBe('meal')
  })

  it('a push with no screen, or one that is not a hash route of the app, carries none', async () => {
    await loadSW()
    for (const url of [undefined, 'https://elsewhere.example/#/food', '/food', '#food', 'javascript:alert(1)', '#/a b', 42]) {
      await push({ title: 'x', body: 'y', url })
    }
    expect(shown.map(s => s.opts.data?.url)).toEqual(Array(7).fill(undefined))
  })
})

describe('sw.js opens the screen on a tap', () => {
  it('an open window is focused and moved to the route, keeping its own address', async () => {
    await loadSW()
    const w = windowAt('https://gym.test/myGym/?x=1#/today')
    self.clients.matchAll = async () => [w]
    const e = await tap({ url: '#/food' })
    expect(e.notification.close).toHaveBeenCalled()
    expect(w.focus).toHaveBeenCalled()
    expect(w.navigate).toHaveBeenCalledWith('https://gym.test/myGym/?x=1#/food')
    expect(self.clients.openWindow).not.toHaveBeenCalled()
  })

  it('with no window open, the app opens at the route', async () => {
    await loadSW()
    await tap({ url: '#/food' })
    expect(self.clients.openWindow).toHaveBeenCalledWith('./#/food')
  })

  it('a window that cannot be moved stays focused, and the tap does not fail', async () => {
    await loadSW()
    const w = windowAt('https://gym.test/#/today')
    w.navigate = vi.fn(async () => { throw new TypeError('not controlled') })
    self.clients.matchAll = async () => [w]
    await expect(tap({ url: '#/food' })).resolves.toBeTruthy()
    expect(w.focus).toHaveBeenCalled()
  })

  it('no route, or one that is not the app\'s, opens the app as before', async () => {
    await loadSW()
    for (const data of [undefined, {}, { url: 'https://elsewhere.example/' }, { url: '/food' }]) {
      const w = windowAt('https://gym.test/#/today')
      self.clients.matchAll = async () => [w]
      await tap(data)
      expect(w.focus).toHaveBeenCalled()
      expect(w.navigate).not.toHaveBeenCalled()
    }
    self.clients.matchAll = async () => []
    await tap({ url: 'https://elsewhere.example/' })
    expect(self.clients.openWindow).toHaveBeenCalledWith('./')
  })
})
