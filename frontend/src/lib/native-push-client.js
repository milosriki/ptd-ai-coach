// Native APNs / FCM push notification client for PTD AI Coach (E10).
//
// - Registers native device token with Zone B (`POST ${brainUrl}/api/push/register`) when authenticated.
// - Deregisters device token on sign-out (`DELETE ${brainUrl}/api/push/register`) so a shared phone
//   never leaks a prior member's proactive check-ins to the next member.
// - Routes lock-screen push taps (`pushNotificationActionPerformed`) directly to `/coach` (or any
//   allowlisted `ptdcoach://` deep link parsed by `parseWidgetLink`).
import { MOBILE, nativePlatform, setRemoteMissedWorkout } from './mobile.js'
import { offlineBuild } from './build-caps.js'
import { nativeFetch } from './capacitor-fetch.js'
import { parseWidgetLink } from './widget-links.js'
import { resolveBrainUrl, loadBrainSession, clearBrainSession } from './ptd-mobile-auth.js'

export const PUSH_TOKEN_KEY = 'ptd_native_push_token_v1'
// Which way the token last reached Zone B: 'direct' (the phone's own Zone B session) or 'relay'
// (through this app's server, for a phone without one). Deregistration takes the same way back.
export const PUSH_ROUTE_KEY = 'ptd_native_push_route_v1'

const store = () => { try { return typeof localStorage === 'undefined' ? null : localStorage } catch { return null } }
const defaultFetch = (url, init) => nativeFetch(url, init)
// The app's own server (the paired Zone A), signed in as the member: POST|DELETE /api/me/push-token.
const defaultRelay = async (method, body) => {
  const { api } = await import('./api.js')
  return api('/api/me/push-token', { method, body: JSON.stringify(body), timeout: 10000 })
}
const saveRoute = r => { try { if (r) store()?.setItem(PUSH_ROUTE_KEY, r); else store()?.removeItem(PUSH_ROUTE_KEY) } catch { /* ignore */ } }
const readRoute = () => { try { return store()?.getItem(PUSH_ROUTE_KEY) || '' } catch { return '' } }
// Every outcome is written to the console so a tester's network log and Xcode both show it; the
// token itself never is. Before this, a missing session or a refusal left no trace anywhere.
const note = (outcome, extra = {}) => { try { console.info('[push] ' + JSON.stringify({ outcome, ...extra })) } catch { /* ignore */ } }
const registrations = new Set()
let registrationAttempt = 0
let listenerSession = 0
const useLocalMissedWorkout = () => { registrationAttempt++; setRemoteMissedWorkout(false) }

export function readStoredPushToken() {
  try { return store()?.getItem(PUSH_TOKEN_KEY) || '' } catch { return '' }
}

function saveStoredPushToken(token) {
  try {
    if (token) store()?.setItem(PUSH_TOKEN_KEY, String(token))
    else store()?.removeItem(PUSH_TOKEN_KEY)
  } catch { /* ignore storage restrictions */ }
}

/** Resolve the route a tapped push notification should open (always strictly allowlisted). */
export function routeForPushAction(action) {
  const data = action?.notification?.data || action?.data || {}
  const rawUrl = typeof data.url === 'string' ? data.url.trim() : ''
  if (rawUrl) {
    const parsed = parseWidgetLink(rawUrl)
    if (parsed?.to) return parsed.to
  }
  const route = typeof data.route === 'string' ? data.route.trim() : ''
  if (route === '/coach' || route === '/home' || route === '/stats' || route === '/') return route
  return '/coach'
}

/** Register an APNs/FCM token with Zone B (`POST /api/push/register`). */
export async function registerNativePushToken(token, { config = null, brainUrl = '', sessionToken = '', platform = '', fetchFn = defaultFetch, relayFn = defaultRelay } = {}) {
  const attempt = ++registrationAttempt
  const confirmed = ok => {
    if (attempt === registrationAttempt) setRemoteMissedWorkout(ok && config?.remoteMissedWorkout === true)
  }
  const cleanToken = String(token || '').trim()
  if (!cleanToken) { confirmed(false); return { ok: false, skipped: 'empty_token' } }
  saveStoredPushToken(cleanToken)
  const stored = await loadBrainSession()
  const auth = String(sessionToken || stored?.sessionToken || '').trim()
  const plat = platform || (await nativePlatform().catch(() => 'ios')) || 'ios'
  const runRelay = async () => {
    if (attempt !== registrationAttempt) return { ok: false, skipped: 'superseded' }
    let relayReq
    try {
      relayReq = Promise.resolve().then(() => relayFn('POST', { token: cleanToken, platform: plat }))
      registrations.add(relayReq)
      const r = await relayReq
      const ok = r?.ok === true && r?.linked === true
      if (ok) saveRoute('relay')
      note(ok ? 'relay_registered' : 'relay_not_linked', { platform: plat })
      confirmed(false)   // remote missed-workout reminders wait for a direct receipt
      return { ok, via: 'relay', linked: r?.linked === true }
    } catch (e) {
      note('relay_failed', { status: e?.status ?? 0 })
      confirmed(false)
      return { ok: false, via: 'relay', status: e?.status ?? 0 }
    } finally { registrations.delete(relayReq) }
  }
  if (!auth) {
    // No Zone B session on this phone (signed in on an older build, or it expired): the app's own
    // server relays the token for the signed-in member. Only linked:true counts as registered.
    return runRelay()
  }
  const base = String(brainUrl || stored?.brainUrl || resolveBrainUrl(config)).replace(/\/+$/, '')
  if (attempt !== registrationAttempt) return { ok: false, skipped: 'superseded' }
  let request
  try {
    request = fetchFn(`${base}/api/push/register`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${auth}`,
      },
      body: JSON.stringify({ token: cleanToken, platform: plat }),
      signal: AbortSignal.timeout?.(8000),
    })
    registrations.add(request)
    const res = await request
    if (res?.status === 401) {
      registrations.delete(request)
      return runRelay()
    }
    const receipt = res?.ok && config?.remoteMissedWorkout === true && typeof res.json === 'function'
      ? await res.json().catch(() => null) : null
    confirmed(receipt?.registered === true && receipt?.ok === true && receipt?.platform === plat)
    if (res?.ok) saveRoute('direct')
    note(res?.ok ? 'direct_registered' : 'direct_refused', { status: res?.status ?? 0 })
    return { ok: !!res?.ok, status: res?.status ?? 0 }
  } catch {
    confirmed(false)
    note('direct_failed')
    return { ok: false, status: 0 }
  } finally { registrations.delete(request) }
}

/** Deregister this device's push token from Zone B on logout (`DELETE /api/push/register`). */
export async function deregisterNativePushToken({ config = null, brainUrl = '', sessionToken = '', token = '', fetchFn = defaultFetch, relayFn = defaultRelay, clearSession = true, preserveOnFail = false } = {}) {
  if (!preserveOnFail) {
    listenerSession++
    useLocalMissedWorkout()
  }
  const cleanToken = String(token || readStoredPushToken()).trim()
  const stored = await loadBrainSession()
  const auth = String(sessionToken || stored?.sessionToken || '').trim()
  const base = String(brainUrl || stored?.brainUrl || resolveBrainUrl(config)).replace(/\/+$/, '')
  let ok = false
  if (cleanToken && auth) {
    try {
      // An earlier registration must settle before deletion, or a delayed POST could
      // reattach a signed-out member's device after their DELETE finished.
      await Promise.allSettled([...registrations])
      const res = await fetchFn(`${base}/api/push/register?token=${encodeURIComponent(cleanToken)}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${auth}`,
        },
        body: JSON.stringify({ token: cleanToken }),
        signal: AbortSignal.timeout?.(6000),
      })
      ok = !!res?.ok
    } catch { ok = false }
  }
  // If direct deregistration was skipped or refused (e.g., expired local Zone B session), always
  // fall back to the authenticated Zone A relay while the member's session here is still valid.
  if (cleanToken && !ok) {
    try {
      await Promise.allSettled([...registrations])
      const r = await relayFn('DELETE', { token: cleanToken })
      ok = r?.ok === true
    } catch { ok = false }
  }
  note(ok ? 'deregistered' : 'deregister_failed', { hadToken: !!cleanToken })
  if (!preserveOnFail || ok) {
    saveRoute('')
    saveStoredPushToken('')
  }
  if (clearSession) await clearBrainSession()
  return { ok, hadToken: !!cleanToken }
}

/**
 * Boot native push listeners and registration on mobile.
 * Wires `pushNotificationActionPerformed` -> `nav('/coach')` (or allowlisted deep link).
 * Returns an async cleanup function.
 */
export async function startNativePush({ nav, config = null, brainUrl = '', sessionToken = '', mobile = MOBILE, deps = {} } = {}) {
  if (!mobile || offlineBuild()) return () => {}
  const session = ++listenerSession
  useLocalMissedWorkout()
  let PushNotifications = deps.PushNotifications
  if (!PushNotifications) {
    try {
      const mod = await import('@capacitor/push-notifications')
      PushNotifications = mod.PushNotifications
    } catch {
      return () => {}
    }
  }
  if (!PushNotifications) return () => {}

  const handles = []
  try {
    if (typeof PushNotifications.addListener === 'function') {
      handles.push(await PushNotifications.addListener('pushNotificationActionPerformed', action => {
        if (session !== listenerSession) return
        const dest = routeForPushAction(action)
        try { nav?.(dest) } catch { /* ignore nav errors */ }
      }))
      handles.push(await PushNotifications.addListener('registration', async ev => {
        if (session !== listenerSession) return
        const tok = String(ev?.value || '').trim()
        if (tok) {
          try { await registerNativePushToken(tok, { config, brainUrl, sessionToken, fetchFn: deps.fetchFn, relayFn: deps.relayFn }) }
          catch { if (session === listenerSession) useLocalMissedWorkout() }
        }
      }))
      handles.push(await PushNotifications.addListener('registrationError', () => {
        if (session === listenerSession) useLocalMissedWorkout()
      }))
    }

    let perms = typeof PushNotifications.checkPermissions === 'function'
      ? await PushNotifications.checkPermissions()
      : { receive: 'granted' }
    if (perms?.receive === 'prompt' && typeof PushNotifications.requestPermissions === 'function') {
      perms = await PushNotifications.requestPermissions()
    }
    if (perms?.receive === 'granted' && typeof PushNotifications.register === 'function') {
      await PushNotifications.register()
    }
  } catch {
    if (session === listenerSession) useLocalMissedWorkout()
    /* non-fatal on simulators / F-Droid / offline builds where PushNotifications plugin is absent */
  }

  return () => {
    if (session === listenerSession) { listenerSession++; useLocalMissedWorkout() }
    while (handles.length) {
      const h = handles.pop()
      try { h?.remove?.() } catch { /* gone */ }
    }
  }
}
