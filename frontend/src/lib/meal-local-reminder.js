// The meal reminders on the phones. In a browser signed in to a server they come as a web push
// from the server's reminder tick (api/meal-reminder.js, api/server.js mealTick); the phone app has
// no web push, so lib/mobile.js syncReminder queues them here as local notifications instead, with
// the workout and check-in reminders, and cancels and requeues them on every sync.
//
// The member's answers are the ones the onboarding saved (lib/onboarding-v2.js):
//   S.ptdReminderMode   'meals' (a reminder per meal) | 'daily' (one a day) | 'off'
//   S.ptdMealTimes      { breakfast, lunch, dinner, daily }, each 'HH:MM', only the ones they set
// No time is ever filled in for the member: a meal without a time has no reminder.
//
// One repeating notification per time (`schedule.on`, every day at that hour and minute, on the
// phone's own clock), each on its own fixed id. The words are the server's
// (api/push-messages.js mealReminderPush): change both together. The evening streak save is not
// here: it depends on what gets logged during the day, which a notification queued ahead cannot know.
import { cleanMealTimes, MEALS } from './onboarding-v2.js'

export const MEAL_ID_BASE = 5000
const KEYS = [...MEALS, 'daily']
/** Every id a meal reminder can have, for the cancel before each reschedule. */
export const MEAL_IDS = KEYS.map((_, i) => ({ id: MEAL_ID_BASE + i }))
export const MEAL_KIND = 'meal_reminder'
export const MEAL_ROUTE = '/food'

// The first word of the member's name, as the server takes it (cleanNext, then the first word):
// an account that never gave a name can carry its email there, and that is not a greeting.
const firstName = v => (typeof v === 'string' ? v : '')
  .replace(/[\u0000-\u001f\u007f‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120)
  .split(' ').filter(w => w && !w.includes('@'))[0]?.slice(0, 24) || ''

// Literal t() calls, so scripts/check-source-strings.mjs sees every line. Without a name the line
// reads on without one, as the server's does.
function wordsOf(key, name, t) {
  if (key === 'breakfast') return { title: t('Breakfast'), body: name ? t('Morning, {0}. A photo of breakfast takes a few seconds.', name) : t('Morning. A photo of breakfast takes a few seconds.') }
  if (key === 'lunch') return { title: t('Lunch'), body: name ? t('Lunch time, {0}. One photo and it is logged.', name) : t('Lunch time. One photo and it is logged.') }
  if (key === 'dinner') return { title: t('Dinner'), body: name ? t('Dinner time, {0}. A photo of your plate and you are done.', name) : t('Dinner time. A photo of your plate and you are done.') }
  return { title: t('Meal log'), body: name ? t('One photo of a meal today, {0}. It takes a few seconds.', name) : t('One photo of a meal today. It takes a few seconds.') }
}

// English with the placeholders filled, for a caller that passes no translator.
const english = (s, ...args) => args.reduce((v, a, i) => v.replaceAll('{' + i + '}', a), s)

/** The local notifications for the member's meal reminders: none with reminders off or no time set. */
export function buildMealNotifications(S, { t = english } = {}) {
  const mode = S?.ptdReminderMode
  const keys = mode === 'meals' ? MEALS : mode === 'daily' ? ['daily'] : []
  const times = cleanMealTimes(S?.ptdMealTimes)
  const name = firstName(S?.ptdName)
  return keys.filter(k => times[k]).map(k => {
    const [hour, minute] = times[k].split(':').map(Number)
    return {
      id: MEAL_ID_BASE + KEYS.indexOf(k),
      ...wordsOf(k, name, t),
      extra: { kind: MEAL_KIND, route: MEAL_ROUTE, meal: k },
      schedule: { on: { hour, minute }, allowWhileIdle: true },
    }
  })
}

/** Whether a delivered or tapped notification is one of these (by kind, or by id for one without its extra). */
export function isMealNotification(n) {
  if (!n) return false
  if (n.extra?.kind === MEAL_KIND) return true
  return Number.isInteger(n.id) && n.id >= MEAL_ID_BASE && n.id < MEAL_ID_BASE + KEYS.length
}
