// The meal reminders and the evening "streak save": what is due at a moment on the member's own
// clock. Pure: the profile, a time and a zone in, a list out. The tick in server.js sends what
// this answers with and keeps the record of what went out (`user.lastMeal`).
//
// The member's answers are the ones the onboarding saved (frontend/src/lib/onboarding-v2.js):
//   S.ptdReminderMode   'meals' (a reminder per meal) | 'daily' (one a day) | 'off'
//   S.ptdMealTimes      { breakfast, lunch, dinner, daily }, each 'HH:MM', only the ones they set
// No time is ever filled in for the member: a meal without a time has no reminder, and with no
// time at all there is nothing to send, the evening save included.
//
// The evening save is one push on an evening with nothing logged that day: no workout dated
// today and today not in S.ptdFoodDays (the meal days the app remembers, lib/ptd-habit.js). Its
// time is the member's latest reminder time plus EVENING_GAP_MIN, never before EVENING_EARLIEST;
// a time past EVENING_LATEST leaves no room in the day and there is no evening save, rather than
// one after midnight for a day that is over.
//
// streakDay is a hand copy of the frontend's habitWalk (lib/ptd-habit.js, "THE SHIELD RULE"),
// since the api image has no frontend: change both together (test/meal-reminder.test.js runs the
// streak cases of frontend/src/lib/ptd-habit.test.js).

export const MEALS = ['breakfast', 'lunch', 'dinner'];
// How long after its minute a reminder is still sent: the catch-up window of the other
// reminders (server.js REMINDER_WINDOW_MIN), so a restart across the minute does not lose it.
export const WINDOW_MIN = 15;
export const EVENING_GAP_MIN = 90;
export const EVENING_EARLIEST = '20:00';
export const EVENING_LATEST = '23:30';
const SHIELD_START = 2, SHIELD_MAX = 2, SHIELD_EVERY = 7;   // lib/ptd-habit.js

const DAY = 86400000;
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const list = v => (Array.isArray(v) ? v : []);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const isDate = d => typeof d === 'string' && ISO.test(d);
const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const toTime = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

/** The evening save's time for a list of slots, or null when there is none. */
export function eveningTime(slots) {
  if (!slots.length) return null;
  const t = Math.max(Math.max(...slots.map(s => toMin(s.time))) + EVENING_GAP_MIN, toMin(EVENING_EARLIEST));
  return t > toMin(EVENING_LATEST) ? null : toTime(t);
}

/**
 * What the member asked for: { slots: [{ key, time }], evening, tz? }. `slots` is empty with
 * reminders off or no time set. `tz` is the zone the profile already holds for its other
 * reminders (the meal times are saved without one); without it nothing can be sent.
 * Small on purpose: the tick keeps it per user instead of the whole profile.
 */
export function mealPlan(S) {
  const times = isMap(S?.ptdMealTimes) ? S.ptdMealTimes : {};
  const keys = S?.ptdReminderMode === 'meals' ? MEALS : S?.ptdReminderMode === 'daily' ? ['daily'] : [];
  const slots = keys.filter(k => typeof times[k] === 'string' && TIME.test(times[k])).map(k => ({ key: k, time: times[k] }));
  const tz = [S?.reminder?.tz, S?.checkinReminder?.tz].find(z => typeof z === 'string' && z);
  return { slots, evening: eveningTime(slots), ...(tz ? { tz } : {}) };
}

/** The date, time and weekday (0 Sunday) at `ms` in `tz`, or null for a zone that is not one. */
export function localNow(ms, tz) {
  if (typeof tz !== 'string' || !tz) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(new Date(ms));
    const g = t => parts.find(p => p.type === t)?.value;
    const date = `${g('year')}-${g('month')}-${g('day')}`;
    return { date, hhmm: `${g('hour')}:${g('minute')}`, weekday: new Date(date + 'T12:00:00Z').getUTCDay() };
  } catch { return null; }   // skipped rather than guessed, as the other reminders do
}

// What already went out, as the tick keeps it: { d: 'YYYY-MM-DD', k: [keys] }. Anything else, or
// another day's record, is nothing sent.
const sentOn = (sent, date) => (isMap(sent) && sent.d === date ? list(sent.k).filter(k => typeof k === 'string') : []);

/** The record once `keys` went out on `date`. Another day's record is dropped, not carried. */
export function noteSent(sent, date, keys) {
  return { d: date, k: [...new Set([...sentOn(sent, date), ...keys])] };
}

/**
 * The slots whose window is open at `now` ({ date, hhmm }) and that did not go out yet today:
 * meal keys, and 'evening' for the evening save. Same day only: a 23:55 reminder is not owed at
 * 00:05. Read from the plan alone, so the tick can ask without parsing a profile.
 */
export function openSlots(plan, now, sent, windowMin = WINDOW_MIN) {
  if (!now || !plan?.slots?.length) return [];
  const done = sentOn(sent, now.date), min = toMin(now.hhmm);
  const open = time => { const late = min - toMin(time); return late >= 0 && late <= windowMin; };
  return [...plan.slots, ...(plan.evening ? [{ key: 'evening', time: plan.evening }] : [])]
    .filter(s => open(s.time) && !done.includes(s.key)).map(s => s.key);
}

/** Whether anything was logged on `date`: a workout, or a meal the app remembered. */
export function loggedOn(S, date) {
  return list(S?.workouts).some(w => w?.d === date) || list(S?.ptdFoodDays).includes(date);
}

/**
 * The day of the streak `today` is once something is logged on it: the running streak plus one,
 * or the streak itself when today already counts. 1 for a member with nothing behind them.
 */
export function streakDay(S, today) {
  const active = new Set([...list(S?.workouts).map(w => w?.d), ...list(S?.ptdFoodDays)].filter(isDate));
  const first = [...active].filter(d => d <= today).sort()[0];
  if (!first) return 1;
  const flex = Number.isInteger(S?.ptdFlexDay) ? S.ptdFlexDay : null;
  // A missed day won back the day after by three meals (frontend lib/ptd-restore.js restoredDaysOf):
  // only an entry restored on the day after its missed day counts.
  const restored = new Set(list(S?.ptdRestores).filter(r => isDate(r?.day) && isDate(r?.on)
    && new Date(Date.parse(r.day + 'T12:00:00Z') + DAY).toISOString().slice(0, 10) === r.on).map(r => r.day));
  let streak = 0, shields = SHIELD_START, count = 0;
  for (let t = Date.parse(first + 'T12:00:00Z'), end = Date.parse(today + 'T12:00:00Z'); t <= end; t += DAY) {
    const d = new Date(t).toISOString().slice(0, 10);
    if (active.has(d)) {
      streak++; count++;
      if (count % SHIELD_EVERY === 0 && shields < SHIELD_MAX) shields++;
    } else if (d === today) {
      // open: nothing decided yet
    } else if (flex != null && new Date(t).getUTCDay() === flex) {
      // the flex day off costs nothing
    } else if (restored.has(d) && streak > 0) {
      // a restored day is covered: no shield, no break
    } else if (shields > 0 && streak > 0) shields--;
    else streak = 0;
  }
  return active.has(today) ? streak : streak + 1;
}

/**
 * What is due at `nowMs` for a member in `tz`, given what already went out (`sent`, see noteSent):
 *   { date, meals, evening, day }
 * `meals` are the meal reminders to send now ('breakfast' | 'lunch' | 'dinner' | 'daily'),
 * `evening` whether the evening save is, and `day` the streak day it names (0 when it is not due).
 * The evening save is not owed on the member's weekly flex day (S.ptdFlexDay): a day off there
 * breaks nothing, so there is nothing to save. `date` is null when the zone cannot be read.
 */
export function mealRemindersDue(S, nowMs, tz, sent = null, { windowMin = WINDOW_MIN } = {}) {
  const now = localNow(nowMs, tz);
  if (!now) return { date: null, meals: [], evening: false, day: 0 };
  const open = openSlots(mealPlan(S), now, sent, windowMin);
  const flexDay = Number.isInteger(S?.ptdFlexDay) && S.ptdFlexDay === now.weekday;
  const evening = open.includes('evening') && !flexDay && !loggedOn(S, now.date);
  return { date: now.date, meals: open.filter(k => k !== 'evening'), evening, day: evening ? streakDay(S, now.date) : 0 };
}
