import { describe, expect, it } from 'vitest'
import { mealRemindersOn, zoneToStamp } from './reminder-zone.js'

const DUBAI = 'Asia/Dubai', LONDON = 'Europe/London'

describe('mealRemindersOn', () => {
  it('is the member asking for a reminder per meal or one a day', () => {
    expect(mealRemindersOn({ ptdReminderMode: 'meals' })).toBe(true)
    expect(mealRemindersOn({ ptdReminderMode: 'daily' })).toBe(true)
    expect(mealRemindersOn({ ptdReminderMode: 'off' })).toBe(false)
    expect(mealRemindersOn({})).toBe(false)
    expect(mealRemindersOn(null)).toBe(false)
  })
})

describe('zoneToStamp', () => {
  it('a workout reminder that is on follows the phone to a new zone', () => {
    expect(zoneToStamp({ reminder: { on: true, tz: DUBAI } }, LONDON)).toBe(LONDON)
  })

  it('meal reminders follow the phone too, with the workout reminder off', () => {
    expect(zoneToStamp({ ptdReminderMode: 'meals', reminder: { on: false, tz: DUBAI } }, LONDON)).toBe(LONDON)
    expect(zoneToStamp({ ptdReminderMode: 'daily', reminder: { on: false, tz: DUBAI } }, LONDON)).toBe(LONDON)
  })

  it('meal reminders with no zone saved yet get the phone\'s', () => {
    expect(zoneToStamp({ ptdReminderMode: 'meals', reminder: { on: false, tz: null } }, DUBAI)).toBe(DUBAI)
    expect(zoneToStamp({ ptdReminderMode: 'meals' }, DUBAI)).toBe(DUBAI)
  })

  it('nothing is written when the zone is already the phone\'s', () => {
    expect(zoneToStamp({ reminder: { on: true, tz: DUBAI } }, DUBAI)).toBe(null)
    expect(zoneToStamp({ ptdReminderMode: 'meals', reminder: { on: false, tz: DUBAI } }, DUBAI)).toBe(null)
  })

  it('nothing is written with every reminder off: the profile is not touched on load', () => {
    expect(zoneToStamp({ reminder: { on: false, tz: DUBAI } }, LONDON)).toBe(null)
    expect(zoneToStamp({ ptdReminderMode: 'off', reminder: { on: false, tz: DUBAI } }, LONDON)).toBe(null)
    expect(zoneToStamp({}, LONDON)).toBe(null)
    expect(zoneToStamp(null, LONDON)).toBe(null)
  })

  it('a zone that is not a name is never written', () => {
    for (const tz of ['', null, undefined, 4]) expect(zoneToStamp({ reminder: { on: true, tz: DUBAI } }, tz)).toBe(null)
  })
})
