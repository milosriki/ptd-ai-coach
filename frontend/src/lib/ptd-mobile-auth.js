// PTD AI Coach native mobile auth & RevenueCat 14.2.0 IAP bridge (Zone A -> Zone B).
//
// Auth-first flow (Design Issue 2 / E8):
//   1. Member authenticates with Zone B (POST `${brainUrl}/api/auth/mobile-session`) returning
//      verified `{ userId, email, active, sessionToken }`.
//   2. Active member (iOS or Android) proceeds directly to Zone A OIDC sign-in -> 5-tab app.
//   3. Inactive iOS member binds RevenueCat 14.2.0 to `zoneBUserId` via `Purchases.logIn`,
//      presents the single monthly StoreKit offering + Restore Purchases, then bridges the
//      entitlement to Zone B (`POST /api/billing/sync-revenuecat` + up-to-10s poll) before
//      completing Zone A OIDC sign-in.
//   4. Inactive Android member stays strictly sign-in-only (zero external checkout URLs or prices).
import { nativeFetch } from './capacitor-fetch.js'
import { trialFromPackage, trialEligibility, rememberTrial } from './ptd-trial.js'
import { secureGet, secureSet, secureRemove } from './coach-secrets.js'

export const DEFAULT_BRAIN_URL = 'https://my.ptdcoach.ai'
export const DEFAULT_SERVER_URL = 'https://ptdcoach.ai'
export const FALLBACK_IOS_PRICE = 'App Store price unavailable'
export const BRAIN_SESSION_KEY = 'ptd_zone_b_session_v1'
export const PTD_TERMS_URL = 'https://my.ptdcoach.ai/terms'
export const PTD_PRIVACY_URL = 'https://my.ptdcoach.ai/privacy'

/**
 * Adds `app=ios` to a my.ptdcoach.ai path or URL (query and fragment kept). With it the site
 * leaves out sign-up, checkout, prices and web-purchase wording (App Store rule 3.1.1).
 */
export function withIosAppFlag(pathOrUrl) {
  const s = String(pathOrUrl || '')
  const cut = s.indexOf('#')
  const head = cut === -1 ? s : s.slice(0, cut)
  const hash = cut === -1 ? '' : s.slice(cut)
  if (/[?&]app=ios(&|$)/.test(head)) return s
  return head + (head.includes('?') ? '&' : '?') + 'app=ios' + hash
}

export const resolveBrainUrl = config =>
  String(config?.brainUrl || import.meta.env?.VITE_PTD_BRAIN_URL || DEFAULT_BRAIN_URL).trim().replace(/\/+$/, '')

export const resolveServerUrl = config =>
  String(config?.serverUrl || import.meta.env?.VITE_PTD_SERVER_URL || DEFAULT_SERVER_URL).trim().replace(/\/+$/, '')

export const revenueCatIosKey = () =>
  String(import.meta.env?.VITE_REVENUECAT_IOS_KEY || '').trim()

const defaultFetch = (url, init) => nativeFetch(url, init)
const defaultSleep = ms => new Promise(r => setTimeout(r, ms))

async function parseJson(res) {
  try { return await res.json() } catch { return {} }
}

/** Persist the Zone B mobile session token in secure storage (for push registration/logout). */
export async function saveBrainSession(session) {
  if (!session?.sessionToken) return
  try {
    await secureSet(BRAIN_SESSION_KEY, JSON.stringify({
      userId: session.userId || '',
      email: session.email || '',
      sessionToken: session.sessionToken,
      brainUrl: session.brainUrl || DEFAULT_BRAIN_URL,
    }))
  } catch { /* non-fatal: in-memory flow still works */ }
}

export async function loadBrainSession() {
  try {
    const raw = await secureGet(BRAIN_SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed.sessionToken === 'string' && parsed.sessionToken ? parsed : null
  } catch { return null }
}

export async function clearBrainSession() {
  try { await secureRemove(BRAIN_SESSION_KEY) } catch { /* gone */ }
}

/**
 * Step 1: Authenticate against Zone B (`POST /api/auth/mobile-session`).
 * Returns `{ userId, email, active, sessionToken, subscriptionStatus, provider }`.
 */
export async function authenticateMobileSession(brainUrl, { email, password, mode = 'signin', name = '' }, { fetchFn = defaultFetch } = {}) {
  const base = String(brainUrl || DEFAULT_BRAIN_URL).replace(/\/+$/, '')
  const cleanEmail = String(email || '').trim().toLowerCase()
  const cleanPass = String(password || '')
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw Object.assign(new Error('Enter a valid email address.'), { code: 'invalid_email', status: 400 })
  }
  if (!cleanPass || (mode === 'signup' && cleanPass.length < 10)) {
    throw Object.assign(new Error(mode === 'signup' ? 'Password must be at least 10 characters.' : 'Enter your password.'), { code: 'invalid_password', status: 400 })
  }
  let res
  try {
    res = await fetchFn(`${base}/api/auth/mobile-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        email: cleanEmail,
        password: cleanPass,
        action: mode,
        mode,
        ...(name && mode === 'signup' ? { name: String(name).trim().slice(0, 80) } : {}),
      }),
      signal: AbortSignal.timeout?.(12_000),
    })
  } catch {
    throw Object.assign(new Error('Could not reach PTD AI Coach. Check your connection and try again.'), { code: 'network', status: 0 })
  }
  const data = await parseJson(res)
  if (!res.ok) {
    throw Object.assign(
      new Error(data?.error || (res.status === 401 ? 'Incorrect email or password.' : 'Sign-in failed. Please try again.')),
      { code: data?.code || 'auth_failed', status: res.status }
    )
  }
  const session = {
    userId: String(data.userId || data.user?.id || ''),
    email: String(data.email || data.user?.email || cleanEmail),
    active: Boolean(data.active ?? data.entitlement?.active),
    sessionToken: String(data.sessionToken || data.token || ''),
    idToken: typeof data.idToken === 'string' && data.idToken ? data.idToken : null,
    subscriptionStatus: String(data.subscriptionStatus || data.status || data.entitlement?.status || (data.active ? 'active' : 'none')),
    provider: data.provider || data.billingProviders?.[0] || data.entitlement?.provider || null,
    brainUrl: base,
  }
  if (!session.userId) {
    throw Object.assign(new Error('Invalid account response from server.'), { code: 'bad_response', status: 500 })
  }
  await saveBrainSession(session)
  return session
}

/** Re-check current membership status with an existing Zone B mobile session token. */
export async function checkMobileMembership(brainUrl, sessionToken, { fetchFn = defaultFetch } = {}) {
  const base = String(brainUrl || DEFAULT_BRAIN_URL).replace(/\/+$/, '')
  let res
  try {
    res = await fetchFn(`${base}/api/auth/mobile-session`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
      },
      signal: AbortSignal.timeout?.(10_000),
    })
  } catch {
    throw Object.assign(new Error('Could not check your membership right now. Try again.'), { code: 'network', status: 0 })
  }
  const data = await parseJson(res)
  if (!res.ok) {
    throw Object.assign(new Error(data?.error || 'Could not check your membership.'), { code: data?.code || 'check_failed', status: res.status })
  }
  return {
    userId: String(data.userId || data.user?.id || ''),
    email: String(data.email || data.user?.email || ''),
    active: Boolean(data.active ?? data.entitlement?.active),
    idToken: typeof data.idToken === 'string' && data.idToken ? data.idToken : null,
    subscriptionStatus: String(data.subscriptionStatus || data.status || data.entitlement?.status || (data.active ? 'active' : 'none')),
    provider: data.provider || data.billingProviders?.[0] || data.entitlement?.provider || null,
  }
}

/**
 * Deletes the signed-in Zone B account (`POST /api/auth/mobile-session/delete-account`) with the
 * mobile Bearer session token, then forgets that token. Works before any membership exists
 * (App Store rule 5.1.1(v)). Throws `{ status, code }` and keeps the session when refused.
 */
export async function deleteMobileAccount(brainUrl, sessionToken, { fetchFn = defaultFetch } = {}) {
  const base = String(brainUrl || DEFAULT_BRAIN_URL).replace(/\/+$/, '')
  if (!sessionToken) throw Object.assign(new Error('Sign in again, then delete the account.'), { code: 'no_session', status: 401 })
  let res
  try {
    res = await fetchFn(`${base}/api/auth/mobile-session/delete-account`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${sessionToken}` },
      body: JSON.stringify({ confirm: 'delete-account' }),
      signal: AbortSignal.timeout?.(12_000),
    })
  } catch {
    throw Object.assign(new Error('Could not reach PTD AI Coach. Check your connection and try again.'), { code: 'network', status: 0 })
  }
  const data = await parseJson(res)
  if (!res.ok || data?.ok !== true) {
    throw Object.assign(new Error(data?.error || 'Could not delete the account.'), { code: data?.code || 'delete_failed', status: res.status })
  }
  await clearBrainSession()
  return { deleted: true }
}

/* ----------------------------- RevenueCat 14.2.0 (iOS) ----------------------------- */

let rcConfigured = false
let rcActiveUserId = null

// Capacitor proxies expose an apparent `then` method. Resolve the module (or a plain
// wrapper for injected clients), never the proxy itself, across a Promise boundary.
function loadPurchasesModule(injected) {
  return injected ? { Purchases: injected } : import('@revenuecat/purchases-capacitor')
}

export function _resetRevenueCatState() {
  rcConfigured = false
  rcActiveUserId = null
}

/** Configure RevenueCat 14.2.0 once and always bind the verified Zone B userId via logIn(). */
export async function initRevenueCat({ apiKey = revenueCatIosKey(), appUserId }, { Purchases: injected } = {}) {
  if (!appUserId) throw Object.assign(new Error('Account ID required before Apple Store setup.'), { code: 'missing_user' })
  const { Purchases } = await loadPurchasesModule(injected)
  if (!rcConfigured) {
    if (!apiKey) throw Object.assign(new Error('App Store billing is not configured in this build.'), { code: 'missing_rc_key' })
    await Purchases.configure({ apiKey, appUserID: String(appUserId) })
    rcConfigured = true
    rcActiveUserId = String(appUserId)
  }
  if (rcActiveUserId !== String(appUserId)) {
    await Purchases.logIn({ appUserID: String(appUserId) })
    rcActiveUserId = String(appUserId)
  } else if (typeof Purchases.logIn === 'function') {
    await Purchases.logIn({ appUserID: String(appUserId) })
  }
}

function hasActiveEntitlement(customerInfo) {
  const active = customerInfo?.entitlements?.active
  return !!(active && typeof active === 'object' && Object.keys(active).length > 0)
}

function isUserCancelled(err) {
  if (!err) return false
  if (err.userCancelled === true || err.userCancelled === 'true') return true
  const code = String(err.code ?? '').toLowerCase()
  const msg = String(err.message ?? '').toLowerCase()
  return code === '1' || code === 'purchase_cancelled' || code === 'purchase_cancelled_error' || msg.includes('cancel')
}

/** Load the single monthly App Store offering package + localized price string. */
export async function loadIosOffering({ Purchases: injected } = {}) {
  const { Purchases } = await loadPurchasesModule(injected)
  const res = await Purchases.getOfferings()
  const current = res?.current || res?.offerings?.current || null
  const available = Array.isArray(current?.availablePackages) ? current.availablePackages : []
  const pkg = current?.monthly || available.find(p => p?.packageType === 'MONTHLY') || null
  const rawPrice = pkg?.product?.priceString || ''
  const priceLabel = rawPrice ? (rawPrice.includes('/') ? rawPrice : `${rawPrice}/month`) : FALLBACK_IOS_PRICE
  // The free trial only when the App Store gives it to this Apple ID (lib/ptd-trial.js).
  const trial = rawPrice ? trialFromPackage(pkg, await trialEligibility(Purchases, pkg)) : null
  rememberTrial(trial)
  return { pkg: rawPrice ? pkg : null, priceLabel, offering: current, trial }
}

/** Purchase an iOS StoreKit package via RevenueCat 14.2.0. Cancelled purchase returns `{ cancelled: true }` calmly. */
export async function purchaseIosPackage(aPackage, { Purchases: injected } = {}) {
  if (!aPackage) throw Object.assign(new Error('App Store subscription offer is not available right now.'), { code: 'no_package' })
  const { Purchases } = await loadPurchasesModule(injected)
  try {
    const res = await Purchases.purchasePackage({ aPackage })
    const customerInfo = res?.customerInfo || null
    return { cancelled: false, customerInfo, active: hasActiveEntitlement(customerInfo) }
  } catch (e) {
    if (isUserCancelled(e)) return { cancelled: true, customerInfo: null, active: false }
    throw e
  }
}

/** Restore prior Apple ID App Store purchases via RevenueCat 14.2.0. */
export async function restoreIosPurchases({ Purchases: injected } = {}) {
  const { Purchases } = await loadPurchasesModule(injected)
  const res = await Purchases.restorePurchases()
  const customerInfo = res?.customerInfo || res || null
  return { restored: hasActiveEntitlement(customerInfo), customerInfo }
}

/**
 * Post-IAP sync bridge: notify Zone B (`POST /api/billing/sync-revenuecat`) and poll
 * membership status for up to 10s so Zone A OIDC never fires before Postgres reflects active.
 */
export async function syncRevenueCatEntitlement(brainUrl, sessionToken, {
  fetchFn = defaultFetch,
  pollMs = 1500,
  maxWaitMs = 10_000,
  sleep = defaultSleep,
  now = Date.now,
} = {}) {
  const base = String(brainUrl || DEFAULT_BRAIN_URL).replace(/\/+$/, '')
  try {
    const r = await fetchFn(`${base}/api/billing/sync-revenuecat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
      },
      body: '{}',
      signal: AbortSignal.timeout?.(8000),
    })
    if (r?.ok) {
      const body = await parseJson(r)
      if (body?.active === true || body?.entitlement?.active === true) {
        return { active: true, synced: true, idToken: typeof body.idToken === 'string' && body.idToken ? body.idToken : null }
      }
    }
  } catch { /* fall through to polling */ }

  const deadline = now() + maxWaitMs
  while (now() < deadline) {
    await sleep(Math.min(pollMs, Math.max(0, deadline - now())))
    try {
      const st = await checkMobileMembership(base, sessionToken, { fetchFn })
      if (st.active) return { active: true, synced: true, idToken: st.idToken || null }
    } catch { /* keep retrying until deadline */ }
  }
  return { active: false, timedOut: true }
}

/**
 * Mints a 60-second signed web handoff URL (`POST /api/auth/handoff`) using the mobile
 * Keychain session token so opening web Nutrition never asks the member to sign in twice.
 */
export async function createBrainWebHandoffUrl(brainUrl, sessionToken, next = '/?tab=nutrition', { fetchFn = defaultFetch } = {}) {
  const base = String(brainUrl || DEFAULT_BRAIN_URL).replace(/\/+$/, '')
  const fallback = `${base}${next.startsWith('/') ? next : '/?tab=nutrition'}`
  if (!sessionToken) return fallback
  try {
    const res = await fetchFn(`${base}/api/auth/handoff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${sessionToken}`,
      },
      body: JSON.stringify({ next }),
      signal: AbortSignal.timeout?.(6000),
    })
    if (!res?.ok) return fallback
    const data = await parseJson(res)
    return typeof data?.url === 'string' && data.url.startsWith(`${base}/`) ? data.url : fallback
  } catch {
    return fallback
  }
}

/**
 * Opens a Zone B web surface (e.g. Nutrition) already authenticated from the native mobile app.
 * On iOS, uses an in-app SFSafariViewController sheet via `OidcBrowser.openSheet` so tapping Done
 * returns immediately to the app and triggers a live macro refresh.
 */
export async function openBrainWebSurface(brainUrl, next = '/?tab=nutrition', { fetchFn = defaultFetch } = {}) {
  const base = String(brainUrl || DEFAULT_BRAIN_URL).replace(/\/+$/, '')
  const saved = await loadBrainSession()
  const page = (await nativeIos()) ? withIosAppFlag(next) : next
  const targetUrl = await createBrainWebHandoffUrl(saved?.brainUrl || base, saved?.sessionToken || '', page, { fetchFn })
  return openInAppBrowser(targetUrl)
}

async function nativeIos() {
  try {
    const { Capacitor } = await import('@capacitor/core')
    return !!(Capacitor?.isNativePlatform?.() && Capacitor.getPlatform?.() === 'ios')
  } catch { return false }
}

/**
 * Opens a web page in the iOS in-app SFSafariViewController sheet (`OidcBrowser.openSheet`), so
 * tapping Done returns straight to the app; a browser window anywhere else.
 */
export async function openInAppBrowser(url) {
  try {
    const { Capacitor, registerPlugin } = await import('@capacitor/core')
    if (Capacitor?.isNativePlatform?.() && Capacitor.getPlatform?.() === 'ios') {
      const OidcBrowser = registerPlugin('OidcBrowser')
      if (OidcBrowser && typeof OidcBrowser.openSheet === 'function') {
        await OidcBrowser.openSheet({ url })
        return { usedSheet: true, url }
      }
    }
  } catch { /* fall through to standard browser window */ }
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
  return { usedSheet: false, url }
}
