// The comeback note: one push to a member who has been quiet for QUIET_DAYS full days on their own
// clock, sent in the daytime. Pure: the profile, a time, a zone and what already went out in; what
// is owed out. The tick in server.js sends it and keeps the record (`user.comeback`).
//
// Quiet means nothing logged: no workout dated on those days and none of them in S.ptdFoodDays
// (the meal days the app remembers, lib/ptd-habit.js). Only the full days before today count, so
// a member is quiet on the fourth day after their last active one, and not before. Somebody with
// nothing logged at all is new, not quiet: the note is never their first push.
//
// Once per quiet spell. A spell is named by the last active day before it, so the record is that
// day ({ a, d }: the spell and the date the note went out). The note is not owed again until the
// member logs something, which gives a later last active day, and then goes quiet again.

export const QUIET_DAYS = 3;
// The daytime hours it may go out in, on the member's clock: late enough not to be the first
// thing in the morning, done before the evening reminders. A wide window, so a restart or a
// stalled tick inside the day still sends it.
export const COMEBACK_FROM = '10:00';
export const COMEBACK_UNTIL = '18:00';

const DAY = 86400000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isDate = d => typeof d === 'string' && ISO.test(d) && !Number.isNaN(Date.parse(d + 'T12:00:00Z'));
const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const list = v => (Array.isArray(v) ? v : []);
const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
// Calendar arithmetic on ISO dates at UTC noon: no zone or DST edge can move the day.
const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);

/** Whether `hhmm` on the member's clock is inside the daytime window. */
export function comebackWindowOpen(hhmm) {
  if (typeof hhmm !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hhmm)) return false;
  const m = toMin(hhmm);
  return m >= toMin(COMEBACK_FROM) && m <= toMin(COMEBACK_UNTIL);
}

/** The latest day up to `today` with a workout or a meal logged, or null when there is none. */
export function lastActive(S, today) {
  const days = [...list(S?.workouts).map(w => w?.d), ...list(S?.ptdFoodDays)].filter(d => isDate(d) && d <= today);
  return days.length ? days.sort().at(-1) : null;
}

// The member's date and time at `ms` in `tz`, or null for a zone that is not one.
function localNow(ms, tz) {
  if (typeof tz !== 'string' || !tz) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(new Date(ms));
    const g = t => parts.find(p => p.type === t)?.value;
    return { date: `${g('year')}-${g('month')}-${g('day')}`, hhmm: `${g('hour')}:${g('minute')}` };
  } catch { return null; }   // skipped rather than guessed, as the other reminders do
}

/**
 * Whether the note is owed at `nowMs` for a member in `tz`, given the record of the last one
 * (`sent`, see noteComeback): { date, spell } when it is, null when it is not. `spell` is the last
 * active day the quiet followed.
 */
export function comebackDue(S, nowMs, tz, sent = null) {
  const now = localNow(nowMs, tz);
  if (!now || !comebackWindowOpen(now.hhmm)) return null;
  const last = lastActive(S, now.date);
  if (!last || last >= addDays(now.date, -QUIET_DAYS)) return null;   // new, or not quiet long enough
  if (isMap(sent) && sent.a === last) return null;                     // this spell had its note
  return { date: now.date, spell: last };
}

/** The record once the note for `spell` went out (or was skipped by the daily cap) on `date`. */
export function noteComeback(date, spell) {
  return { a: spell, d: date };
}
