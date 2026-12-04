import { describe, expect, it, vi } from 'vitest'
import { trialFromPackage, trialEligibility, trialReminderAt, syncTrialReminder, TRIAL_REMINDER_ID, ELIGIBLE } from './ptd-trial.js'

const pkg = (intro = { price: 0, periodUnit: 'WEEK', periodNumberOfUnits: 1, cycles: 1 }) =>
  ({ product: { identifier: 'ptd_coach_monthly', priceString: 'AED 369.99', introPrice: intro } })

describe('trial words only when the App Store grants the trial', () => {
  it('a free week for an eligible Apple ID is a 7-day trial, then the monthly price', () => {
    expect(trialFromPackage(pkg(), ELIGIBLE)).toEqual({ days: 7, after: 'AED 369.99' })
    expect(trialFromPackage(pkg({ price: 0, periodUnit: 'DAY', periodNumberOfUnits: 7, cycles: 1 }), ELIGIBLE)).toEqual({ days: 7, after: 'AED 369.99' })
  })
  it('no offer, a paid introductory price, an ineligible or unknown Apple ID: no trial', () => {
    expect(trialFromPackage({ product: { priceString: 'AED 369.99' } }, ELIGIBLE)).toBeNull()
    expect(trialFromPackage(pkg({ price: 9.99, periodUnit: 'MONTH', periodNumberOfUnits: 1 }), ELIGIBLE)).toBeNull()
    expect(trialFromPackage(pkg(), 1)).toBeNull()
    expect(trialFromPackage(pkg(), 0)).toBeNull()
    expect(trialFromPackage(null, ELIGIBLE)).toBeNull()
  })
  it('eligibility is asked for the package\'s own product, and a failure counts as unknown', async () => {
    const Purchases = { checkTrialOrIntroductoryPriceEligibility: vi.fn(async () => ({ ptd_coach_monthly: { status: 2 } })) }
    expect(await trialEligibility(Purchases, pkg())).toBe(2)
    expect(Purchases.checkTrialOrIntroductoryPriceEligibility).toHaveBeenCalledWith({ productIdentifiers: ['ptd_coach_monthly'] })
    expect(await trialEligibility({ checkTrialOrIntroductoryPriceEligibility: async () => { throw new Error('x') } }, pkg())).toBe(0)
    expect(await trialEligibility({}, pkg())).toBe(0)
  })
})

describe('the reminder 24 hours before the trial ends', () => {
  const now = Date.parse('2026-12-02T10:00:00Z')
  const info = (over = {}) => ({ entitlements: { active: { pro: { periodType: 'TRIAL', willRenew: true, expirationDate: '2026-12-09T10:00:00Z', ...over } } } })
  it('is set a day before the end of a trial that will renew', () => {
    expect(trialReminderAt(info(), now).at.toISOString()).toBe('2026-12-08T10:00:00.000Z')
  })
  it('not for a cancelled trial, a paid period, or a trial ending within a day', () => {
    expect(trialReminderAt(info({ willRenew: false }), now)).toBeNull()
    expect(trialReminderAt(info({ periodType: 'NORMAL' }), now)).toBeNull()
    expect(trialReminderAt(info({ expirationDate: '2026-12-03T05:00:00Z' }), now)).toBeNull()
    expect(trialReminderAt(null, now)).toBeNull()
  })
  it('schedules one notification with a fixed id, clears it first, and says when notifications are off', async () => {
    const LN = { cancel: vi.fn(async () => {}), checkPermissions: vi.fn(async () => ({ display: 'granted' })), schedule: vi.fn(async () => {}) }
    const r = await syncTrialReminder(info(), { LocalNotifications: LN, now, body: 'Your trial ends tomorrow.' })
    expect(r.scheduled).toBe(true)
    expect(LN.cancel).toHaveBeenCalledWith({ notifications: [{ id: TRIAL_REMINDER_ID }] })
    expect(LN.schedule.mock.calls[0][0].notifications[0]).toMatchObject({ id: TRIAL_REMINDER_ID, body: 'Your trial ends tomorrow.' })
    LN.checkPermissions.mockResolvedValueOnce({ display: 'denied' })
    const off = await syncTrialReminder(info(), { LocalNotifications: LN, now })
    expect(off).toMatchObject({ scheduled: false, reason: 'no-permission' })
    expect(LN.schedule).toHaveBeenCalledTimes(1)
    expect((await syncTrialReminder(info({ willRenew: false }), { LocalNotifications: LN, now })).reason).toBe('no-trial')
  })
})
