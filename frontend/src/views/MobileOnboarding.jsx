// Mobile build only, first launch: the choice useStore.boot() couldn't make on its own — keep
// everything on this device, or connect to a self-hosted openGym server instead. See
// lib/remote.js for the pairing flow this hands off to.
import CoachFace from '../components/CoachFace.jsx'
import Icon from '../components/Icon.jsx'
import { COACHES, coachOf } from '../lib/ptd-coaches.js'
import { syncTrialReminder } from '../lib/ptd-trial.js'
import { useState, useRef, useEffect, lazy, Suspense } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { openLostAccess } from '../components/LostAccess.jsx'
import { t } from '../lib/i18n.js'
import BrandLogo from '../components/BrandLogo.jsx'
import { Button } from '../components/ui.jsx'
import { askAddDeviceData } from '../sheets.jsx'
import { normalizeServerUrl } from '../lib/remote.js'
import { loadCfAccess, saveCfAccess } from '../lib/cf-access.js'
import { useSheetKeyboard } from '../lib/use-sheet-keyboard.js'
import { useOfflineBuild } from '../lib/use-offline-build.js'
import { serverConfig } from '../lib/api.js'
import { oidcOn, oidcLabel } from '../lib/oidc.js'
import { nativePlatform } from '../lib/mobile.js'
import {
  FALLBACK_IOS_PRICE,
  resolveBrainUrl,
  resolveServerUrl,
  authenticateMobileSession,
  checkMobileMembership,
  initRevenueCat,
  loadIosOffering,
  purchaseIosPackage,
  restoreIosPurchases,
  syncRevenueCatEntitlement,
  clearBrainSession,
  deleteMobileAccount,
  openInAppBrowser,
  withIosAppFlag,
  PTD_TERMS_URL,
  PTD_PRIVACY_URL,
} from '../lib/ptd-mobile-auth.js'

// Why a self-delete on the paywall did not go through, in words a member can act on.
export function paywallDeleteError(e) {
  if (e?.status === 409) return t('This account can’t be deleted in the app. Email support@ptdcoach.ai and we will delete it for you.')
  if (e?.status === 401) return t('Your sign-in has ended. Sign in again, then delete the account.')
  if (e?.status === 429) return t('Too many tries. Wait a few minutes and try again.')
  if (e?.code === 'network') return t('Could not reach PTD AI Coach. Check your connection and try again.')
  return t('Couldn’t delete the account. Nothing was removed. Try again.')
}

// Whether the server being typed in offers sign-in with an identity provider, asked once the
// address has been still for a moment. null while unknown or when it offers none.
export function useServerProvider(url, { wait = 600, probe } = {}) {
  const [provider, setProvider] = useState(null)
  useEffect(() => {
    setProvider(null)
    const base = normalizeServerUrl(url)
    if (!base) return
    let live = true
    // Best effort: no answer (or a server from before OIDC) leaves the pairing code as it was.
    const tm = setTimeout(() => {
      try { Promise.resolve((probe || serverConfig)(base)).then(cfg => { if (live && oidcOn(cfg)) setProvider({ base, label: oidcLabel(cfg) }) }, () => {}) }
      catch { /* nothing to ask with */ }
    }, wait)
    return () => { live = false; clearTimeout(tm) }
  }, [url])
  return provider
}

// A plain http:// server works (#428), but whatever the app sends, the pairing code and then its
// token, crosses the network readable. Said once under the field, not in the way: on a home
// network that is often a fine trade. localhost is the phone itself and needs no warning.
export function plainHttp(raw) {
  const base = /^\s*http:\/\//i.test(String(raw || '')) ? normalizeServerUrl(raw) : null
  if (!base) return false
  const host = new URL(base).hostname
  return !/^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/i.test(host)
}


// The sheet's slide-up (index.css @keyframes sheetup, .34s) plus a frame: a field focused before
// it lands has the keyboard reveal it at a position the sheet is about to leave.
export const SHEET_SETTLE_MS = 400

// `server`: the address the token is most likely for (the one being typed into ConnectSheet).
const openCfAccess = server => useUI.getState().openSheet(close => <CfAccessSheet close={close} server={server} />)

// A server behind Cloudflare Access (lib/cf-access.js): the service token that lets this phone
// through, entered before pairing because the pairing request has to get through as well. It is
// saved with the address of its server and only ever sent there, so the sheet asks for that
// address too and says it: a stored token shows the server it belongs to, not `server`.
export function CfAccessSheet({ close, server = '' }) {
  const [addr, setAddr] = useState(typeof server === 'string' ? server : '')
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [had, setHad] = useState(false)
  const [busy, setBusy] = useState(false)
  const addrRef = useRef(null)
  const onFocus = useSheetKeyboard(addrRef, true, { reveal: true })
  const origin = normalizeServerUrl(addr)
  useEffect(() => {
    loadCfAccess().then(c => { if (c) { setClientId(c.clientId); setClientSecret(c.clientSecret); setHad(true); if (c.origin) setAddr(c.origin) } })
  }, [])
  const save = async (id, secret) => {
    if (!!id.trim() !== !!secret.trim()) { useUI.getState().toast(t('Enter both the Client ID and the Client Secret')); return }
    if (id.trim() && !origin) { useUI.getState().toast(t('Enter the address of the server this token is for')); return }
    setBusy(true)
    try {
      const saved = await saveCfAccess({ clientId: id, clientSecret: secret, server: origin })
      close()
      useUI.getState().toast(saved ? t('Saved') : t('Removed'))
    } catch (e) { useUI.getState().toast(e.message || t('Could not save')) }
    finally { setBusy(false) }
  }
  return <div className="kb-lift">
    <h3>{t('Cloudflare Access')}</h3>
    <div className="muted small" style={{ marginBottom: 14 }}>
      {t('Only if your server is behind Cloudflare Access: the service token this phone sends with every request to it. Kept in this phone’s secure storage.')}
    </div>
    <input ref={addrRef} className="input" placeholder={t('Server address (e.g. gym.example.com)')} value={addr} aria-label={t('Server address (e.g. gym.example.com)')}
      onFocus={onFocus} onChange={e => setAddr(e.target.value)} autoCapitalize="none" autoCorrect="off" inputMode="url" />
    {origin && <div className="dim small" role="note" style={{ marginTop: 8, lineHeight: 1.45, overflowWrap: 'anywhere' }}>
      {t('Sent only to {0}, never to another server.', new URL(origin).host)}
    </div>}
    <div style={{ height: 10 }} />
    <input className="input" placeholder="CF-Access-Client-Id" value={clientId} onFocus={onFocus}
      onChange={e => setClientId(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
    <div style={{ height: 10 }} />
    <input className="input" type="password" placeholder="CF-Access-Client-Secret" value={clientSecret} onFocus={onFocus}
      onChange={e => setClientSecret(e.target.value)} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" />
    <div style={{ height: 12 }} />
    <Button variant="primary" onClick={() => save(clientId, clientSecret)} disabled={busy}>{t('Save')}</Button>
    {had && <>
      <div style={{ height: 10 }} />
      <Button icon="trash" onClick={() => save('', '')} disabled={busy}>{t('Remove')}</Button>
    </>}
  </div>
}

// `again`: a phone whose server stopped accepting it (components/ServerSync.jsx pairAgain) — the
// address it had is filled in when it still has one, so only the new code is left to type, and
// the sheet says that what the phone kept is merged, not replaced.
export function ConnectSheet({ close, initialUrl = '', again = false }) {
  const { connectToServer, connectWithProvider } = useStore()
  const [url, setUrl] = useState(initialUrl)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  // Why the last try failed, under the fields: a toast is gone in two seconds, too soon to read
  // "the server was reached but refused the app's request" and act on it (#329).
  const [error, setError] = useState('')
  const ref = useRef(null)
  const codeRef = useRef(null)
  // The sheet stands on the keyboard and scrolls the focused field into view itself (index.css
  // .kb-lift). On iOS the code field went out of sight above the screen (TestFlight build 26):
  // the sheet sat at the bottom under the keys, so WebKit scrolled the pinned page to reach the
  // field, and the first focus came 250 ms into the sheet's 340 ms slide-up, measured on a
  // sheet still moving. The autofocus now waits for the sheet to land.
  const onFocus = useSheetKeyboard(ref, true, { reveal: true })
  useEffect(() => {
    const tm = setTimeout(() => (initialUrl ? codeRef : ref).current?.focus(), SHEET_SETTLE_MS)
    return () => clearTimeout(tm)
  }, [])
  const go = async () => {
    if (!url.trim() || !code.trim()) { useUI.getState().toast(t('Enter your server address and the code')); return }
    setBusy(true)
    setError('')
    try { await connectToServer(url.trim(), code.trim(), askAddDeviceData); close(); useUI.getState().toast(t('Connected')) }
    catch (e) { setError(e.message || t('Could not connect')) }
    finally { setBusy(false) }
  }
  const provider = useServerProvider(url)
  const viaProvider = async () => {
    setBusy(true)
    setError('')
    try { await connectWithProvider(provider.base, provider.label, askAddDeviceData); close(); useUI.getState().toast(t('Connected')) }
    catch (e) { if (e?.code !== 'cancelled') setError(e.message || t('Could not connect')) }
    finally { setBusy(false) }
  }
  return <div className="kb-lift">
    <h3>{again ? t('Pair again') : t('Connect to my server')}</h3>
    <div className="muted small" style={{ marginBottom: 14 }}>
      {again
        ? t('Open Settings → Account → “Pair the mobile app” on your openGym site in a browser and enter the new code shown there. What this phone kept is merged into your account.')
        : t('Open Settings → Account → “Pair the mobile app” on the openGym site you’re already signed into, then enter its address and the code shown there.')}
    </div>
    <input ref={ref} className="input" placeholder={t('Server address (e.g. gym.example.com)')} value={url}
      onFocus={onFocus} onChange={e => setUrl(e.target.value)} autoCapitalize="none" autoCorrect="off" inputMode="url" />
    {plainHttp(url) && <div className="dim small" role="note" style={{ marginTop: 8, lineHeight: 1.45 }}>
      {t('Plain http:// isn’t encrypted. Fine on your home network, but use https:// if your server is reachable from the internet.')}
    </div>}
    {/* The server signs people in with its identity provider: that, in the phone's own browser,
        instead of a code from a browser that is already signed in. */}
    {provider && <>
      <div style={{ height: 12 }} />
      <Button variant="primary" icon="shield" onClick={viaProvider} disabled={busy}>{t('Sign in with {0}', provider.label)}</Button>
      <div className="dim small" style={{ margin: '12px 0 2px', textAlign: 'center' }}>{t('or use a pairing code')}</div>
    </>}
    <div style={{ height: 10 }} />
    <input ref={codeRef} className="input" placeholder={t('Pairing code')} maxLength={8} value={code}
      onFocus={onFocus} onChange={e => setCode(e.target.value.toUpperCase())} style={{ letterSpacing: '.14em', fontWeight: 600, textAlign: 'center' }} />
    {error && <div className="small" role="alert" style={{ color: 'var(--red)', marginTop: 10, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{t(error)}</div>}
    <div style={{ height: 12 }} />
    <Button variant={provider ? undefined : 'primary'} onClick={go} disabled={busy}>{busy ? t('Connecting…') : t('Connect')}</Button>
    <div style={{ height: 10 }} />
    <Button icon="key" onClick={() => openCfAccess(normalizeServerUrl(url) || '')} disabled={busy}>{t('Cloudflare Access')}</Button>
    <Button variant="ghost" className="dim" onClick={openLostAccess} disabled={busy}>{t('Lost access?')}</Button>
  </div>
}

// The quiz before sign-in (iPhone): loaded when it is opened, like the other views.
const CoachIntake = lazy(() => import('./CoachIntake.jsx'))

export function PtdMobileOnboarding({ platformOverride = null, authDeps = {} } = {}) {
  const config = useStore(s => s.config)
  const connectWithProvider = useStore(s => s.connectWithProvider)
  const connectWithIdToken = useStore(s => s.connectWithIdToken)
  // The coach chosen in the quiz before sign-in (lib/ptd-coaches.js), named on the trial screens.
  const coachName = useStore(s => coachOf(s.S?.ptdCoach).name)
  const initialPlatform = (() => {
    if (platformOverride) return platformOverride
    const p = globalThis.Capacitor?.getPlatform?.()
    return p === 'ios' || p === 'android' ? p : 'ios'
  })()
  const [platform, setPlatform] = useState(initialPlatform)
  // iPhone, best flow (2 Dec 2026): a new install starts with the quiz, before any account
  // ('welcome', then 'quiz': views/CoachIntake.jsx guest mode), and signs up to save the plan.
  // Android keeps sign-in first: it has no purchase path in the app. A returning member taps
  // "I already have an account". A quiz already answered on this phone goes straight to saving it.
  const quizDone = useStore(s => !!s.S?.coach?.intakeDraft?.guestDone)
  const [step, setStep] = useState(() => initialPlatform !== 'ios' ? 'auth' : quizDone ? 'auth' : 'welcome')
  // 'welcome' | 'quiz' | 'auth' | 'checking' | 'ios_offer' | 'ios_syncing' | 'android_inactive'
  const [authMode, setAuthMode] = useState(() => quizDone ? 'signup' : 'signin') // 'signin' | 'signup' (iOS only)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [session, setSession] = useState(null)
  const [offering, setOffering] = useState({ pkg: null, priceLabel: FALLBACK_IOS_PRICE, loading: false, trial: null })
  // The trial's three screens (lib/ptd-trial.js): 0 "try free", 1 "we'll remind you", 2 start.
  // Without a trial the App Store really grants, only the price screen shows.
  const [trialStep, setTrialStep] = useState(0)
  const [remind, setRemind] = useState(null)   // notifications allowed for the reminder: true / false / unknown
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (platformOverride) { setPlatform(platformOverride); return }
    let live = true
    nativePlatform().then(p => {
      if (!live || !p) return
      setPlatform(p)
      if (p !== 'ios') setStep(st => (st === 'welcome' || st === 'quiz' ? 'auth' : st))
    }).catch(() => {})
    return () => { live = false }
  }, [platformOverride])

  const isIos = platform === 'ios'
  const brainUrl = resolveBrainUrl(config)
  const serverUrl = resolveServerUrl(config)
  const labelStyle = { display: 'block', textAlign: 'left', fontSize: '1rem', fontWeight: 600, marginBottom: 6, color: 'var(--label)' }
  const fieldStyle = { fontSize: '1rem', minHeight: 48 }
  const primaryStyle = { minHeight: 48, fontSize: '1rem' }
  const secondaryStyle = { minHeight: 44, fontSize: '1rem' }

  const finishOidc = async (sessOverride = null) => {
    setBusy(true)
    setError('')
    setStep('checking')
    try {
      const idToken = sessOverride?.idToken || session?.idToken || null
      if (idToken && typeof connectWithIdToken === 'function') {
        await connectWithIdToken(serverUrl, idToken, askAddDeviceData)
      } else {
        await connectWithProvider(serverUrl, 'PTD AI Coach', askAddDeviceData)
      }
    } catch (e) {
      if (e?.code === 'cancelled') {
        setError('Sign-in was cancelled. Tap Try again to finish opening PTD AI Coach.')
      } else {
        setError(e?.message || 'Could not complete sign-in. Try again.')
      }
      setBusy(false)
    }
  }

  const prepareIosOffer = async sess => {
    setStep('ios_offer')
    setNotice('')
    setError('')
    setOffering(o => ({ ...o, loading: true }))
    try {
      await initRevenueCat({ appUserId: sess.userId }, authDeps)
      const off = await loadIosOffering(authDeps)
      setOffering({ pkg: off.pkg, priceLabel: off.priceLabel || FALLBACK_IOS_PRICE, loading: false, trial: off.trial || null })
      setTrialStep(0)
    } catch (e) {
      setOffering({ pkg: null, priceLabel: FALLBACK_IOS_PRICE, loading: false, trial: null })
      setError(e?.message || 'Could not load App Store membership details. Try again.')
    } finally {
      setBusy(false)
    }
  }

  const routeAfterSession = async sess => {
    setSession(sess)
    if (sess.active) {
      await finishOidc(sess)
      return
    }
    if (isIos) {
      await prepareIosOffer(sess)
    } else {
      setStep('android_inactive')
      setBusy(false)
    }
  }

  const submitAuth = async e => {
    e?.preventDefault?.()
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    setStep('checking')
    try {
      const effectiveMode = isIos ? authMode : 'signin'
      const sess = await authenticateMobileSession(brainUrl, { email, password, mode: effectiveMode, name }, authDeps)
      await routeAfterSession(sess)
    } catch (err) {
      setError(err?.message || 'Could not sign in. Please check your details and try again.')
      setStep('auth')
      setBusy(false)
    }
  }

  const recheckMembership = async () => {
    if (!session || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    setStep('checking')
    try {
      const st = await checkMobileMembership(brainUrl, session.sessionToken, authDeps)
      const next = { ...session, ...st }
      setSession(next)
      await routeAfterSession(next)
    } catch (err) {
      setError(err?.message || 'Could not check your membership right now. Try again.')
      setBusy(false)
    }
  }

  const resetAccount = async () => {
    await clearBrainSession()
    setSession(null)
    setPassword('')
    setError('')
    setNotice('')
    setConfirmDelete(false)
    setBusy(false)
    setStep('auth')
  }

  // App Store rule 5.1.1(v): an account made here can be deleted here, before any membership.
  const deleteAccountIos = async () => {
    if (!session || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await deleteMobileAccount(brainUrl, session.sessionToken, authDeps)
      await resetAccount()
      setEmail('')
      setName('')
      setAuthMode('signin')
      setNotice(t('Your account was deleted.'))
    } catch (err) {
      setError(paywallDeleteError(err))
      setBusy(false)
    }
  }

  const openForgotPassword = () => {
    const page = `${brainUrl}/reset-password`
    openInAppBrowser(isIos ? withIosAppFlag(page) : page).catch(() => {})
  }

  const legalLink = (url, label) => (
    <a href={url} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 6px', color: 'var(--label)', textDecoration: 'underline' }}
      onClick={e => { e.preventDefault(); openInAppBrowser(url).catch(() => {}) }}>
      {label}
    </a>
  )

  const subscribeIos = async () => {
    if (!session || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await initRevenueCat({ appUserId: session.userId }, authDeps)
      const purchase = await purchaseIosPackage(offering.pkg, authDeps)
      if (purchase.cancelled) {
        setBusy(false)
        return
      }
      setStep('ios_syncing')
      // The reminder the trial screens promised, from the subscription's own end date.
      if (offering.trial) {
        import('@capacitor/local-notifications')
          .then(({ LocalNotifications }) => syncTrialReminder(purchase.customerInfo, { LocalNotifications,
            body: t('Your free trial ends tomorrow. Keep going, or cancel in Apple ID settings before then.') }))
          .catch(() => {})
      }
      const synced = await syncRevenueCatEntitlement(brainUrl, session.sessionToken, authDeps)
      if (synced.active) {
        await finishOidc({ ...session, active: true, idToken: synced.idToken || session.idToken || null })
        return
      }
      setError('Your App Store purchase is still confirming. Tap Check again in a moment.')
      setBusy(false)
    } catch (err) {
      setError(err?.message || 'Could not complete App Store purchase. Try again.')
      setStep('ios_offer')
      setBusy(false)
    }
  }

  const restoreIos = async () => {
    if (!session || busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await initRevenueCat({ appUserId: session.userId }, authDeps)
      const res = await restoreIosPurchases(authDeps)
      if (!res.restored) {
        setNotice('No App Store purchase found for this Apple ID. Subscribed on the web? Sign in with your email.')
        setBusy(false)
        return
      }
      setStep('ios_syncing')
      const synced = await syncRevenueCatEntitlement(brainUrl, session.sessionToken, authDeps)
      if (synced.active) {
        await finishOidc({ ...session, active: true, idToken: synced.idToken || session.idToken || null })
        return
      }
      setError('Your restored App Store membership is still confirming. Tap Check again.')
      setBusy(false)
    } catch (err) {
      setError(err?.message || 'Could not restore App Store purchases. Try again.')
      setStep('ios_offer')
      setBusy(false)
    }
  }

  const head = <h1 style={{ margin: '0 0 14px', display: 'flex', justifyContent: 'center' }}><BrandLogo size={36} /></h1>
  const wrap = { display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: '78vh', textAlign: 'center', maxWidth: 420, margin: '0 auto' }

  if (step === 'quiz') return (
    <Suspense fallback={null}>
      <CoachIntake guest onGuestDone={how => {
        if (how === 'back') { setStep('welcome'); return }
        setAuthMode('signup'); setError(''); setStep('auth')
      }} />
    </Suspense>
  )

  return (
    <div className="narrow ptd-onboarding" style={wrap}>
      {head}

      {step === 'welcome' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, textAlign: 'center' }}>
          <div aria-hidden="true" style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
            {COACHES.map(c => <CoachFace key={c.id} coach={c} size={52} />)}
          </div>
          <h2 tabIndex={-1} style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700 }}>{t('Your coach builds your plan in about 3 minutes')}</h2>
          <p style={{ margin: 0, fontSize: '1.0625rem', lineHeight: 1.5, color: 'var(--label-2)' }}>
            {t('Answer a few questions, choose who trains you, and see your plan before you pay anything.')}
          </p>
          <Button type="button" variant="primary" style={primaryStyle} onClick={() => setStep('quiz')}>{t('Get started')}</Button>
          <Button type="button" style={secondaryStyle} onClick={() => { setAuthMode('signin'); setStep('auth') }}>{t('I already have an account')}</Button>
        </div>
      )}

      {step === 'auth' && (
        <form onSubmit={submitAuth} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 style={{ margin: '0 0 6px', fontSize: '1.375rem', fontWeight: 600 }}>{quizDone && authMode === 'signup' ? t('Save your plan') : 'Sign in to PTD AI Coach'}</h2>
          {quizDone && authMode === 'signup' && (
            <p style={{ margin: '0 0 6px', fontSize: '1rem', lineHeight: 1.5, color: 'var(--label-2)' }}>
              {t('Create your account to keep your answers. {0} finishes your plan as soon as you start.', coachName)}
            </p>
          )}
          {isIos && authMode === 'signup' && (
            <div>
              <label htmlFor="ptd-name" style={labelStyle}>Full name</label>
              <input id="ptd-name" className="input" style={fieldStyle} type="text" value={name}
                onChange={e => setName(e.target.value)} autoComplete="name" />
            </div>
          )}
          <div>
            <label htmlFor="ptd-email" style={labelStyle}>Email</label>
            <input id="ptd-email" className="input" style={fieldStyle} type="email" inputMode="email" value={email}
              onChange={e => setEmail(e.target.value)} autoCapitalize="none" autoCorrect="off" autoComplete="email" required />
          </div>
          <div>
            <label htmlFor="ptd-password" style={labelStyle}>Password</label>
            <input id="ptd-password" className="input" style={fieldStyle} type="password" value={password}
              minLength={isIos && authMode === 'signup' ? 10 : undefined}
              placeholder={isIos && authMode === 'signup' ? 'Minimum 10 characters' : undefined}
              onChange={e => setPassword(e.target.value)} autoComplete={isIos && authMode === 'signup' ? 'new-password' : 'current-password'} required />
          </div>
          {error && <div role="alert" style={{ color: 'var(--red)', fontSize: '1rem', textAlign: 'left', lineHeight: 1.45 }}>{t(error)}</div>}
          {notice && <div role="status" aria-live="polite" style={{ color: 'var(--label-2)', fontSize: '1rem', textAlign: 'left', lineHeight: 1.45 }}>{notice}</div>}
          <Button type="submit" variant="primary" disabled={busy} style={primaryStyle}>
            {isIos && authMode === 'signup' ? 'Create account' : 'Sign in'}
          </Button>
          {!(isIos && authMode === 'signup') && (
            <Button
              type="button"
              variant="ghost"
              style={secondaryStyle}
              disabled={busy}
              onClick={openForgotPassword}
            >
              Forgot password?
            </Button>
          )}
          {isIos ? (
            <Button type="button" variant="ghost" style={secondaryStyle} disabled={busy}
              onClick={() => { setError(''); setAuthMode(m => (m === 'signin' ? 'signup' : 'signin')) }}>
              {authMode === 'signin' ? 'Create account' : 'Already have an account? Sign in'}
            </Button>
          ) : (
            <p className="muted" style={{ fontSize: '1rem', marginTop: 8, lineHeight: 1.5 }}>
              Available for active PTD AI Coach members.
            </p>
          )}
        </form>
      )}

      {step === 'checking' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 aria-live="polite" style={{ margin: 0, fontSize: '1.25rem', fontWeight: 600 }}>Checking your membership...</h2>
          {error && <>
            <div role="alert" style={{ color: 'var(--red)', fontSize: '1rem', lineHeight: 1.45 }}>{error}</div>
            <Button type="button" variant="primary" style={primaryStyle} onClick={recheckMembership}>
              Try again
            </Button>
            <Button type="button" style={secondaryStyle} onClick={resetAccount}>
              Use another account
            </Button>
          </>}
        </div>
      )}

      {step === 'ios_offer' && offering.trial && trialStep < 2 && (
        <TrialIntro step={trialStep} trial={offering.trial} coachName={coachName}
          onNext={async () => {
            if (trialStep === 1) setRemind(await askReminderPermission())
            setTrialStep(n => n + 1)
          }} />
      )}
      {step === 'ios_offer' && !(offering.trial && trialStep < 2) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: '1.375rem', fontWeight: 600 }}>{offering.trial ? t('Start your {0}-day free trial', String(offering.trial.days)) : 'Your PTD AI Coach membership'}</h2>
          <p className="muted" style={{ margin: 0, fontSize: '1rem', lineHeight: 1.5 }}>
            Personalized training plans, meal &amp; barcode nutrition sync, and your PTD AI Coach in one place.
          </p>
          <div style={{ fontSize: '1.5rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: 'var(--label)' }}>
            {offering.loading ? 'Loading App Store price...' : offering.trial ? t('Free for {0} days, then {1}', String(offering.trial.days), offering.priceLabel) : offering.priceLabel}
          </div>
          {offering.trial && (
            <p style={{ margin: 0, fontSize: '1rem', lineHeight: 1.5, color: 'var(--label)' }}>
              {remind === false
                ? t('Your trial ends on {0}. Cancel before then in Apple ID settings and you pay nothing.', trialEndLabel(offering.trial.days))
                : t('No payment due now. We will remind you the day before your trial ends on {0}.', trialEndLabel(offering.trial.days))}
            </p>
          )}
          <p className="muted" style={{ margin: 0, fontSize: '1rem', lineHeight: 1.5 }}>
            Subscription automatically renews monthly unless canceled at least 24 hours before the end of the current period. Manage or cancel anytime in Apple ID Account Settings.
          </p>
          <p className="muted" style={{ margin: '-8px 0 0', fontSize: '1rem', lineHeight: 1.5 }}>
            {legalLink(PTD_TERMS_URL, t('Terms of Use'))}
            <span aria-hidden="true"> · </span>
            {legalLink(PTD_PRIVACY_URL, t('Privacy Policy'))}
          </p>
          {error && <div role="alert" style={{ color: 'var(--red)', fontSize: '1rem', lineHeight: 1.45 }}>{t(error)}</div>}
          {notice && <div role="status" aria-live="polite" style={{ color: 'var(--label-2)', fontSize: '1rem', lineHeight: 1.45 }}>{notice}</div>}
          {confirmDelete ? (
            <div role="group" aria-labelledby="ptd-delete-title" style={{ display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'left' }}>
              <h3 id="ptd-delete-title" style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600 }}>{t('Delete your account?')}</h3>
              <p style={{ margin: 0, fontSize: '1rem', lineHeight: 1.5 }}>
                {t('This deletes your PTD AI Coach account: your sign-in, name and email, and anything saved with it, such as workout history, meal and weight logs and notification settings. It cannot be undone.')}
              </p>
              <p className="muted" style={{ margin: 0, fontSize: '1rem', lineHeight: 1.5 }}>
                {t('An App Store subscription is billed by Apple. Deleting the account does not cancel it: cancel it in Apple ID Account Settings.')}
              </p>
              <Button type="button" variant="danger" style={primaryStyle} disabled={busy} onClick={deleteAccountIos}>
                {busy ? t('Deleting…') : t('Delete forever')}
              </Button>
              <Button type="button" style={secondaryStyle} disabled={busy} onClick={() => { setConfirmDelete(false); setError('') }}>
                {t('Keep my account')}
              </Button>
            </div>
          ) : <>
          <Button type="button" variant="primary" style={primaryStyle} disabled={busy || offering.loading}
            onClick={offering.pkg ? subscribeIos : () => prepareIosOffer(session)}>
            {offering.pkg ? (offering.trial ? t('Start free trial') : 'Subscribe') : 'Retry App Store price'}
          </Button>
          <Button type="button" style={secondaryStyle} disabled={busy} onClick={restoreIos}>
            Restore Purchases
          </Button>
          {session?.email && (
            <div className="muted" style={{ fontSize: '1rem', marginTop: 4 }}>
              Signed in as {session.email}
            </div>
          )}
          <Button type="button" variant="ghost" style={secondaryStyle} disabled={busy} onClick={resetAccount}>
            Use another account
          </Button>
          <Button type="button" variant="ghost" style={{ ...secondaryStyle, color: 'var(--red)' }} disabled={busy}
            onClick={() => { setError(''); setNotice(''); setConfirmDelete(true) }}>
            {t('Delete account')}
          </Button>
          </>}
        </div>
      )}

      {step === 'ios_syncing' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 aria-live="polite" style={{ margin: 0, fontSize: '1.25rem', fontWeight: 600 }}>Confirming your App Store membership...</h2>
          {error && <>
            <div role="alert" style={{ color: 'var(--red)', fontSize: '1rem', lineHeight: 1.45 }}>{error}</div>
            <Button type="button" variant="primary" style={primaryStyle} onClick={recheckMembership}>
              Check again
            </Button>
            <Button type="button" style={secondaryStyle} onClick={resetAccount}>
              Use another account
            </Button>
          </>}
        </div>
      )}

      {step === 'android_inactive' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: '1.375rem', fontWeight: 600 }}>No active membership on this account</h2>
          {session?.email && (
            <p className="muted" style={{ margin: 0, fontSize: '1rem', lineHeight: 1.5 }}>
              Signed in as {session.email}
            </p>
          )}
          {error && <div role="alert" style={{ color: 'var(--red)', fontSize: '1rem', lineHeight: 1.45 }}>{t(error)}</div>}
          <Button type="button" variant="primary" style={primaryStyle} disabled={busy} onClick={recheckMembership}>
            Check again
          </Button>
          <Button type="button" style={secondaryStyle} disabled={busy} onClick={resetAccount}>
            Use another account
          </Button>
        </div>
      )}
    </div>
  )
}

export default function MobileOnboarding({ platformOverride = null, authDeps = {} } = {}) {
  const { chooseLocalMode, config } = useStore()
  // openGym Offline (lib/build-caps.js): there is no server to connect to, so one way in.
  const offline = useOfflineBuild()
  const isPtdMode = !offline && (import.meta.env?.VITE_PTD_COACH === '1' || !!config?.ptdMode)
  if (isPtdMode) return <PtdMobileOnboarding platformOverride={platformOverride} authDeps={authDeps} />
  const head = <>
    {/* The official lockup (assets/logo), not an icon from the app's set. */}
    <h1 style={{ margin: '0 0 10px', display: 'flex', justifyContent: 'center' }}><BrandLogo size={36} /></h1>
  </>
  const wrap = { display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: '78vh', textAlign: 'center' }
  return (
    <div className="narrow" style={wrap}>
      {head}
      {offline ? <>
        <div className="muted" style={{ marginBottom: 34 }}>{t('openGym Offline has no internet permission. Your training stays on this phone, full stop.')}</div>
        <Button variant="primary" icon="lock" onClick={() => chooseLocalMode()}>{t('Let’s go')}</Button>
        <div className="dim small" style={{ marginTop: 26, lineHeight: 1.5 }}>
          {t('Back it up now and then in Settings, Data & backup. A file on your phone is the only copy there is.')}
        </div>
      </> : <>
      <div className="muted" style={{ marginBottom: 34 }}>{t('How do you want to use openGym?')}</div>
      <Button variant="primary" icon="lock" onClick={() => chooseLocalMode()}>{t('Use on this device')}</Button>
      <div style={{ height: 10 }} />
      <Button icon="cloud" onClick={() => useUI.getState().openSheet(close => <ConnectSheet close={close} />)}>{t('Connect to my server')}</Button>
      <div className="dim small" style={{ marginTop: 26, lineHeight: 1.5 }}>
        {t('Local keeps everything on this phone. Connecting syncs to your own openGym server instead. You can switch later in Settings.')}
      </div>
      <div style={{ height: 18 }} />
      <Button icon="gear" onClick={() => openCfAccess()}>{t('Connection settings')}</Button>
      </>}
    </div>
  )
}

/* The trial's first two screens, as Cal AI's three-step paywall: "try it free, no payment due
   now", then "we'll remind you before it ends" (where the notification question is asked). The
   third is the price screen above, with the trial's own words. Shown only for a real trial. */
function TrialIntro({ step, trial, coachName, onNext }) {
  const [busy, setBusy] = useState(false)
  const first = step === 0
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, textAlign: 'center' }}>
      <div aria-hidden="true" style={{ display: 'flex', justifyContent: 'center', fontSize: '2.75rem', color: 'var(--acc)' }}><Icon name={first ? 'gift' : 'bell'} /></div>
      <h2 tabIndex={-1} style={{ margin: 0, fontSize: '1.5rem', fontWeight: 700 }}>
        {first ? t('Try PTD AI Coach free for {0} days', String(trial.days)) : t('We will remind you before your trial ends')}
      </h2>
      <p style={{ margin: 0, fontSize: '1.0625rem', lineHeight: 1.5, color: 'var(--label-2)' }}>
        {first
          ? t('No payment due now. {0} and your plan are ready the moment you start.', coachName)
          : t('A notification the day before, so nothing renews by surprise. Then {0}, cancel any time.', trial.after || '')}
      </p>
      <Button type="button" variant="primary" style={{ minHeight: 50, fontSize: '1.0625rem', width: '100%' }} disabled={busy}
        onClick={async () => { setBusy(true); try { await onNext() } finally { setBusy(false) } }}>
        {t('Continue')}
      </Button>
    </div>
  )
}

// The day the trial would end if it started now, in the phone's own words.
function trialEndLabel(days) {
  const d = new Date(Date.now() + days * 86400000)
  try { return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) } catch { return d.toDateString() }
}

// Asked on the "we'll remind you" screen, the moment the reason for it is on screen.
async function askReminderPermission() {
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    let p = (await LocalNotifications.checkPermissions())?.display
    if (p === 'prompt' || p === 'prompt-with-rationale') p = (await LocalNotifications.requestPermissions())?.display
    return p === 'granted'
  } catch { return null }
}
