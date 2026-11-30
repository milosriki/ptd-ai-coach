import { describe, expect, it } from 'vitest'
import { buildMealNotifications, MEAL_IDS, MEAL_ID_BASE, isMealNotification } from './meal-local-reminder.js'

/* The meal reminders on the phone (lib/mobile.js syncReminder): what the member set in the
   onboarding, one repeating daily notification per time, in the server's words. */
const S = (mode, times, more = {}) => ({ ptdReminderMode: mode, ptdMealTimes: times, ...more })
const all = { breakfast: '07:30', lunch: '13:00', dinner: '19:45', daily: '12:15' }

describe('buildMealNotifications', () => {
  it('a reminder per meal: one repeating notification at each time the member set, on its own id', () => {
    const list = buildMealNotifications(S('meals', all, { ptdName: 'Sara Khan' }))
    expect(list.map(n => [n.id, n.schedule])).toEqual([
      [MEAL_ID_BASE, { on: { hour: 7, minute: 30 }, allowWhileIdle: true }],
      [MEAL_ID_BASE + 1, { on: { hour: 13, minute: 0 }, allowWhileIdle: true }],
      [MEAL_ID_BASE + 2, { on: { hour: 19, minute: 45 }, allowWhileIdle: true }],
    ])
    // the server's words (api/push-messages.js mealReminderPush), the first name only
    expect(list.map(n => [n.title, n.body])).toEqual([
      ['Breakfast', 'Morning, Sara. A photo of breakfast takes a few seconds.'],
      ['Lunch', 'Lunch time, Sara. One photo and it is logged.'],
      ['Dinner', 'Dinner time, Sara. A photo of your plate and you are done.'],
    ])
    // a tap opens the Food room
    expect(list.every(n => n.extra?.kind === 'meal_reminder' && n.extra?.route === '/food')).toBe(true)
  })

  it('one a day: only the daily time', () => {
    const list = buildMealNotifications(S('daily', all))
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ id: MEAL_ID_BASE + 3, title: 'Meal log', body: 'One photo of a meal today. It takes a few seconds.', schedule: { on: { hour: 12, minute: 15 } } })
  })

  it('no time is ever filled in: a meal without a time has no reminder', () => {
    expect(buildMealNotifications(S('meals', { lunch: '13:00' })).map(n => n.id)).toEqual([MEAL_ID_BASE + 1])
    expect(buildMealNotifications(S('meals', {}))).toEqual([])
    expect(buildMealNotifications(S('meals', undefined))).toEqual([])
    expect(buildMealNotifications(S('daily', { breakfast: '07:00' }))).toEqual([])
    // a time that is not HH:MM is not a time
    expect(buildMealNotifications(S('meals', { breakfast: '7:30', lunch: '25:00', dinner: 1900 }))).toEqual([])
  })

  it('off, unset or unknown: nothing', () => {
    for (const mode of ['off', undefined, null, 'weekly']) expect(buildMealNotifications(S(mode, all))).toEqual([])
    expect(buildMealNotifications(undefined)).toEqual([])
  })

  it('without a usable name the line reads on without one, and an email is never a greeting', () => {
    for (const ptdName of [undefined, '', '   ', 'sara@example.com']) {
      expect(buildMealNotifications(S('meals', { breakfast: '07:30' }, { ptdName }))[0].body).toBe('Morning. A photo of breakfast takes a few seconds.')
    }
  })

  it('every line goes through the translator', () => {
    const list = buildMealNotifications(S('meals', all, { ptdName: 'Sara' }), { t: (s, ...a) => '[' + s.replace('{0}', a[0]) + ']' })
    expect(list[0].title).toBe('[Breakfast]')
    expect(list[0].body).toBe('[Morning, Sara. A photo of breakfast takes a few seconds.]')
  })

  it('MEAL_IDS lists every id a meal reminder can have, for the cancel before each reschedule', () => {
    expect(MEAL_IDS).toEqual([{ id: MEAL_ID_BASE }, { id: MEAL_ID_BASE + 1 }, { id: MEAL_ID_BASE + 2 }, { id: MEAL_ID_BASE + 3 }])
  })

  it('knows its own notifications by kind or by id', () => {
    const [n] = buildMealNotifications(S('daily', all))
    expect(isMealNotification(n)).toBe(true)
    expect(isMealNotification({ id: MEAL_ID_BASE + 2 })).toBe(true)
    expect(isMealNotification({ id: 2001, extra: { kind: 'missed_workout' } })).toBe(false)
    expect(isMealNotification(undefined)).toBe(false)
  })
})
