// The daily cap: at most DAILY_PUSH_CAP reminder-type pushes reach a member on one day of their
// own clock. Pure: a record, a date and the pushes owed in, what may go out and the new record
// out. The ticks in server.js keep the record on the user in db.json (`user.pushDay`, { d, n }:
// the local date and how many went out on it) and write it before the send, as they do their
// other marks, so a restart cannot hand out the same room twice.
//
// What counts is what the server sends on its own schedule: the meal reminders and the evening
// save, the workout reminder, the missed-workout nudge, the check-in reminder, the weekly review
// when the schedule started it, and the comeback note. What the member set off in the moment (the
// rest timer, a test push, a review they asked for), what other people did (a trainer's comment)
// and the once-a-year wrapped push are not counted and never blocked.
//
// At the cap a push is skipped, not kept for later: the next day starts from nothing.

export const DAILY_PUSH_CAP = 3;

// The order when several are owed at once: the reminders the member set (each meal, the workout)
// first, then the check-in and the review, then the nudges. Lower goes first.
const RANK = {
  breakfast: 0, lunch: 0, dinner: 0, daily: 0, workout: 0,
  checkin: 1, review: 1,
  nudge: 2, evening: 2, comeback: 2,
};
export const COUNTED_PUSHES = Object.freeze(Object.keys(RANK));

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** The member's local date at `ms` in `tz` ('YYYY-MM-DD'), the UTC date when the zone is absent or not one. */
export function pushDay(ms, tz) {
  const zone = typeof tz === 'string' && tz ? tz : 'UTC';
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

// How many went out on `date`: another day's record, or one that is not a record, is none.
const usedOn = (rec, date) => (isMap(rec) && rec.d === date && Number.isInteger(rec.n) && rec.n > 0 ? rec.n : 0);

/** How many counted pushes may still go out on `date`. */
export function pushesLeft(rec, date, cap = DAILY_PUSH_CAP) {
  return Math.max(0, cap - usedOn(rec, date));
}

/**
 * Of `kinds` owed now, the ones that may go out: { send, skip, rec }. A kind that is not counted
 * is always sent and uses no room; it leads `send`. Counted kinds follow in RANK order (meals and
 * the workout first, nudges last, the order given kept within a rank) until the room is used, and
 * the rest are `skip`. `rec` is the record once `send` went out, for `date`; the one handed in is
 * not changed.
 */
export function takePushes(rec, date, kinds, cap = DAILY_PUSH_CAP) {
  const counted = list(kinds).filter(k => Object.hasOwn(RANK, k)).map((k, i) => ({ k, i }))
    .sort((a, b) => RANK[a.k] - RANK[b.k] || a.i - b.i).map(x => x.k);
  const room = pushesLeft(rec, date, cap);
  const go = counted.slice(0, room);
  return {
    send: [...list(kinds).filter(k => !Object.hasOwn(RANK, k)), ...go],
    skip: counted.slice(room),
    rec: { d: date, n: usedOn(rec, date) + go.length },
  };
}
const list = v => (Array.isArray(v) ? v : []);
