// The zone a reminder goes out by. The server sends a reminder by the member's own clock, from
// the zone the profile holds in S.reminder.tz (api/server.js for the workout reminder,
// api/meal-reminder.js for the meal reminders). The app writes the phone's zone there again on
// every load (store/useStore.js), so a member who travels gets a reminder at the new local time
// without opening Settings.
//
// Meal reminders have their own switch (S.ptdReminderMode, set in the onboarding): they need the
// zone kept right with the workout reminder off.

/** The member asked for a reminder per meal or one a day. */
export const mealRemindersOn = S => S?.ptdReminderMode === 'meals' || S?.ptdReminderMode === 'daily'

/**
 * The zone to write to S.reminder.tz on load, or null when nothing needs writing: no reminder is
 * on, the saved zone is already the phone's, or `tz` is not a zone name.
 */
export function zoneToStamp(S, tz) {
  if (typeof tz !== 'string' || !tz) return null
  if (!S?.reminder?.on && !mealRemindersOn(S)) return null
  return S?.reminder?.tz === tz ? null : tz
}
