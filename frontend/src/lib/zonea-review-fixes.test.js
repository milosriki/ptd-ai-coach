// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { decideBack } from './back.js'
import { registerNativePushToken, deregisterNativePushToken } from './native-push-client.js'

describe('Android system back for PTD members vs non-members', () => {
  it('treats /food as root tab and /library as sub-screen for PTD members', () => {
    expect(decideBack({ top: null, pathname: '/food', canGoBack: true, exitArmed: false, member: true })).toBe('arm-exit')
    expect(decideBack({ top: null, pathname: '/library', canGoBack: true, exitArmed: false, member: true })).toBe('history')
    expect(decideBack({ top: null, pathname: '/library', canGoBack: true, exitArmed: false, member: false })).toBe('arm-exit')
  })
})

describe('native-push-client relay fallback and logout race safety', () => {
  it('falls back to relay POST when direct registration gets 401 (expired Zone B session)', async () => {
    const fetchFn = vi.fn(async () => ({ ok: false, status: 401 }))
    const relayFn = vi.fn(async () => ({ ok: true, linked: true }))
    const res = await registerNativePushToken('tok_expired_123456', {
      sessionToken: 'expired-brain-tok',
      brainUrl: 'https://my.ptdcoach.ai',
      platform: 'ios',
      fetchFn,
      relayFn,
    })
    expect(fetchFn).toHaveBeenCalledTimes(1)
    expect(relayFn).toHaveBeenCalledWith('POST', { token: 'tok_expired_123456', platform: 'ios' })
    expect(res).toEqual({ ok: true, via: 'relay', linked: true })
  })

  it('falls back to relay DELETE when direct DELETE fails with 401 and awaits in-flight relay POST', async () => {
    let releasePost
    let markPostStarted
    const postStarted = new Promise(resolve => { markPostStarted = resolve })
    const postPromise = new Promise(resolve => { releasePost = () => resolve({ ok: true, linked: true }) })
    const order = []
    const relayFn = vi.fn(async (method) => {
      if (method === 'POST') {
        order.push('post_start')
        markPostStarted()
        const out = await postPromise
        order.push('post_end')
        return out
      }
      order.push('delete')
      return { ok: true }
    })
    const regP = registerNativePushToken('tok_race_123456', {
      sessionToken: '',
      platform: 'ios',
      relayFn,
    })
    await postStarted
    const delP = deregisterNativePushToken({
      sessionToken: 'expired-brain-tok',
      brainUrl: 'https://my.ptdcoach.ai',
      token: 'tok_race_123456',
      fetchFn: vi.fn(async () => ({ ok: false, status: 401 })),
      relayFn,
      clearSession: false,
    })
    releasePost()
    const [, delRes] = await Promise.all([regP, delP])
    expect(delRes).toEqual({ ok: true, hadToken: true })
    expect(order).toEqual(['post_start', 'post_end', 'delete'])
  })
})
