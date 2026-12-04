// The free trial, as the App Store really grants it (PTD best flow, 2 Dec 2026). Trial words
// ("No payment due now", "Start your 7-day free trial") show only when the monthly package
// carries a free introductory offer AND this Apple ID is eligible for it, both read from
// RevenueCat; a server setting or a hope never makes them appear. And the reminder the paywall
// promises is real: a local notification 24 hours before the trial ends, from the subscription's
// own expiry date, re-checked whenever the app can read the subscription.

// RevenueCat's INTRO_ELIGIBILITY_STATUS: 0 unknown, 1 ineligible, 2 eligible, 3 no offer exists.
export const ELIGIBLE = 2
const UNIT_DAYS = { DAY: 1, WEEK: 7, MONTH: 30, YEAR: 365 }

/** The free trial this package gives this person, or null. `after` is the price that follows. */
export function trialFromPackage(pkg, eligibility) {
  const p = pkg?.product
  const intro = p?.introPrice
  if (!intro || eligibility !== ELIGIBLE) return null
  if (Number(intro.price) !== 0) return null                 // a discount is not a free trial
  const per = UNIT_DAYS[String(intro.periodUnit || '').toUpperCase()]
  const n = Math.floor(Number(intro.periodNumberOfUnits)) * Math.max(1, Math.floor(Number(intro.cycles) || 1))
  if (!per || !Number.isFinite(n) || n < 1) return null
  return { days: per * n, after: p.priceString || '' }
}

/** Asks RevenueCat whether this Apple ID can still have the package's introductory offer. */
export async function trialEligibility(Purchases, pkg) {
  const id = pkg?.product?.identifier
  if (!id || typeof Purchases?.checkTrialOrIntroductoryPriceEligibility !== 'function') return 0
  try {
    const res = await Purchases.checkTrialOrIntroductoryPriceEligibility({ productIdentifiers: [id] })
    return Number(res?.[id]?.status ?? 0)
  } catch { return 0 }
}

// The trial the paywall last read from the App Store, for the onboarding's last screen, which
// describes it only when it is real (components/onboarding/PostBuild.jsx).
let known = null
export const rememberTrial = t => { known = t || null }
export const knownTrial = () => known

export const TRIAL_REMINDER_ID = 91001
const DAY_MS = 86400000

/** When to remind: 24 h before a trial that will renew ends; null for anything else. */
export function trialReminderAt(customerInfo, now = Date.now()) {
  const ents = Object.values(customerInfo?.entitlements?.active || {})
  const trial = ents.find(e => String(e?.periodType || '').toUpperCase() === 'TRIAL')
  if (!trial || trial.willRenew === false) return null
  const ends = Date.parse(trial.expirationDate || '')
  if (!Number.isFinite(ends)) return null
  const at = ends - DAY_MS
  return at > now ? { at: new Date(at), ends: new Date(ends) } : null
}

/** Schedules (or clears) the reminder from what the subscription says now. */
export async function syncTrialReminder(customerInfo, { LocalNotifications, now = Date.now(), body = '' } = {}) {
  if (!LocalNotifications) return { scheduled: false, reason: 'no-plugin' }
  try { await LocalNotifications.cancel({ notifications: [{ id: TRIAL_REMINDER_ID }] }) } catch { /* nothing to cancel */ }
  const when = trialReminderAt(customerInfo, now)
  if (!when) return { scheduled: false, reason: 'no-trial' }
  let perm = 'denied'
  try { perm = (await LocalNotifications.checkPermissions())?.display || 'denied' } catch { /* denied */ }
  if (perm !== 'granted') return { scheduled: false, reason: 'no-permission', ends: when.ends }
  await LocalNotifications.schedule({ notifications: [{ id: TRIAL_REMINDER_ID, title: 'PTD AI Coach', body, schedule: { at: when.at } }] })
  return { scheduled: true, at: when.at, ends: when.ends }
}
