// The meal reminders and the evening "streak save" (meal-reminder.js): what is due at a moment on
// the member's own clock, read from the answers the onboarding saved (frontend/src/lib/
// onboarding-v2.js: ptdReminderMode, ptdMealTimes), and the words of the pushes (push-messages.js).
// The last test runs the tick of a real server.js that sends them (mealTick), in a child whose
// Date.now() is driven by test/fake-clock.mjs. Its subscriptions point at localhost, which the push
// agent refuses: the send fails locally and quietly, and the log line before it is what is counted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';
import { EVENING_EARLIEST, EVENING_GAP_MIN, EVENING_LATEST, WINDOW_MIN, eveningTime, localNow, loggedOn, mealPlan, mealRemindersDue, noteSent, openSlots, streakDay } from '../meal-reminder.js';
import { mealReminderPush } from '../push-messages.js';

const TZ = 'Asia/Dubai';   // UTC+4 all year, so a wall time below is one fixed instant
const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+04:00`);
const TODAY = '2026-12-01';   // a Tuesday (weekday 2)
const meals = (times, more = {}) => ({ ptdReminderMode: 'meals', ptdMealTimes: times, reminder: { tz: TZ }, ...more });
const run = (from, n) => Array.from({ length: n }, (_, i) => new Date(Date.parse(from + 'T12:00:00Z') + i * 86400000).toISOString().slice(0, 10));

test('the plan is the member\'s own times for the mode they picked, and nothing else', () => {
  const times = { breakfast: '08:00', lunch: '13:00', dinner: '19:30', daily: '12:15' };
  assert.deepEqual(mealPlan(meals(times)).slots, [{ key: 'breakfast', time: '08:00' }, { key: 'lunch', time: '13:00' }, { key: 'dinner', time: '19:30' }]);
  assert.deepEqual(mealPlan({ ptdReminderMode: 'daily', ptdMealTimes: times }).slots, [{ key: 'daily', time: '12:15' }]);
  // only the meals with a time: no time is ever filled in for the member
  assert.deepEqual(mealPlan(meals({ lunch: '13:00' })).slots, [{ key: 'lunch', time: '13:00' }]);
  assert.deepEqual(mealPlan({ ptdReminderMode: 'daily', ptdMealTimes: { breakfast: '08:00' } }).slots, []);
});

test('nothing is planned with reminders off, no answer, or no usable time', () => {
  const times = { breakfast: '08:00', daily: '12:00' };
  for (const mode of ['off', null, undefined, 'none', 'MEALS', 7]) {
    assert.deepEqual(mealPlan({ ptdReminderMode: mode, ptdMealTimes: times }), { slots: [], evening: null }, String(mode));
  }
  for (const bad of [undefined, null, [], 'x', {}, { breakfast: '8:00' }, { breakfast: '24:00' }, { lunch: 1300 }, { dinner: '19:60' }]) {
    assert.deepEqual(mealPlan({ ptdReminderMode: 'meals', ptdMealTimes: bad }), { slots: [], evening: null }, JSON.stringify(bad));
  }
  assert.deepEqual(mealPlan(null), { slots: [], evening: null });
});

test('the plan carries the zone the profile already holds, and none when it holds none', () => {
  assert.equal(mealPlan(meals({ lunch: '13:00' })).tz, TZ);
  assert.equal(mealPlan({ ptdReminderMode: 'meals', ptdMealTimes: { lunch: '13:00' }, checkinReminder: { tz: 'Europe/Berlin' } }).tz, 'Europe/Berlin');
  assert.equal('tz' in mealPlan({ ptdReminderMode: 'meals', ptdMealTimes: { lunch: '13:00' } }), false);
});

test('the evening save comes a gap after the latest time the member set, never before 20:00', () => {
  assert.equal(EVENING_GAP_MIN, 90);
  assert.equal(EVENING_EARLIEST, '20:00');
  assert.equal(EVENING_LATEST, '23:30');
  assert.equal(eveningTime([{ key: 'dinner', time: '19:30' }]), '21:00');
  assert.equal(eveningTime([{ key: 'breakfast', time: '08:00' }, { key: 'dinner', time: '21:15' }, { key: 'lunch', time: '13:00' }]), '22:45');
  assert.equal(eveningTime([{ key: 'daily', time: '08:00' }]), '20:00');      // one a day in the morning: still an evening push
  assert.equal(eveningTime([{ key: 'dinner', time: '18:30' }]), '20:00');
  assert.equal(eveningTime([{ key: 'dinner', time: '22:00' }]), '23:30');
  // later than that there is no room left in the day: no evening save, rather than one after midnight
  assert.equal(eveningTime([{ key: 'dinner', time: '22:01' }]), null);
  assert.equal(eveningTime([{ key: 'dinner', time: '23:45' }]), null);
  assert.equal(eveningTime([]), null);
  assert.equal(mealPlan(meals({ dinner: '19:30' })).evening, '21:00');
});

test('the member\'s clock: date and time in their zone, null for a zone that is not one', () => {
  assert.deepEqual(localNow(Date.parse('2026-12-01T04:00:00Z'), TZ), { date: '2026-12-01', hhmm: '08:00', weekday: 2 });
  assert.deepEqual(localNow(Date.parse('2026-12-01T21:30:00Z'), TZ), { date: '2026-12-02', hhmm: '01:30', weekday: 3 });
  assert.deepEqual(localNow(Date.parse('2026-12-01T00:05:00Z'), 'UTC'), { date: '2026-12-01', hhmm: '00:05', weekday: 2 });
  assert.equal(localNow(Date.now(), 'Not/AZone'), null);
  assert.equal(localNow(Date.now(), ''), null);
  assert.equal(localNow(Date.now(), undefined), null);
});

test('a meal reminder is due from its minute for the catch-up window, same day only', () => {
  assert.equal(WINDOW_MIN, 15);
  const S = meals({ breakfast: '08:00', lunch: '13:00' });
  const due = hhmm => mealRemindersDue(S, at(TODAY, hhmm), TZ).meals;
  assert.deepEqual(due('07:59'), []);
  assert.deepEqual(due('08:00'), ['breakfast']);
  assert.deepEqual(due('08:15'), ['breakfast']);
  assert.deepEqual(due('08:16'), []);
  assert.deepEqual(due('13:07'), ['lunch']);
  assert.equal(mealRemindersDue(S, at(TODAY, '08:00'), TZ).date, TODAY);
  // a 23:55 reminder is not owed at 00:05 the next day
  const late = meals({ dinner: '23:55' });
  assert.deepEqual(mealRemindersDue(late, at(TODAY, '23:58'), TZ).meals, ['dinner']);
  assert.deepEqual(mealRemindersDue(late, at('2026-12-02', '00:05'), TZ).meals, []);
  // a narrower window can be asked for
  assert.deepEqual(mealRemindersDue(S, at(TODAY, '08:10'), TZ, null, { windowMin: 5 }).meals, []);
});

test('each meal reminder goes out at most once a day, each meal on its own', () => {
  const S = meals({ breakfast: '08:00', lunch: '08:10' });
  let sent = null;
  let due = mealRemindersDue(S, at(TODAY, '08:05'), TZ, sent);
  assert.deepEqual(due.meals, ['breakfast']);
  sent = noteSent(sent, due.date, due.meals);
  assert.deepEqual(sent, { d: TODAY, k: ['breakfast'] });
  assert.deepEqual(mealRemindersDue(S, at(TODAY, '08:06'), TZ, sent).meals, []);
  due = mealRemindersDue(S, at(TODAY, '08:12'), TZ, sent);
  assert.deepEqual(due.meals, ['lunch']);              // breakfast is still in its window, and done
  sent = noteSent(sent, due.date, due.meals);
  assert.deepEqual(sent, { d: TODAY, k: ['breakfast', 'lunch'] });
  assert.deepEqual(mealRemindersDue(S, at(TODAY, '08:13'), TZ, sent).meals, []);
  // the next day starts clean, and the record of yesterday is dropped with the first send
  due = mealRemindersDue(S, at('2026-12-02', '08:00'), TZ, sent);
  assert.deepEqual(due.meals, ['breakfast']);
  assert.deepEqual(noteSent(sent, due.date, due.meals), { d: '2026-12-02', k: ['breakfast'] });
  // a record that is not one (an older db.json, a hand edit) counts as nothing sent
  for (const junk of [undefined, 'x', 7, [], { d: TODAY }, { d: TODAY, k: 'breakfast' }]) {
    assert.deepEqual(mealRemindersDue(S, at(TODAY, '08:05'), TZ, junk).meals, ['breakfast'], JSON.stringify(junk));
  }
});

test('one a day: a single reminder at the time the member set', () => {
  const S = { ptdReminderMode: 'daily', ptdMealTimes: { daily: '12:30', breakfast: '08:00' }, reminder: { tz: TZ } };
  assert.deepEqual(mealRemindersDue(S, at(TODAY, '08:00'), TZ).meals, []);
  assert.deepEqual(mealRemindersDue(S, at(TODAY, '12:31'), TZ).meals, ['daily']);
  assert.deepEqual(mealRemindersDue(S, at(TODAY, '12:31'), TZ, { d: TODAY, k: ['daily'] }).meals, []);
});

test('nothing is due with reminders off, no times, or no zone to read the clock in', () => {
  const none = { date: null, meals: [], evening: false, day: 0 };
  assert.deepEqual(mealRemindersDue({ ptdReminderMode: 'off', ptdMealTimes: { breakfast: '08:00', dinner: '19:00' } }, at(TODAY, '08:00'), TZ), { ...none, date: TODAY });
  assert.deepEqual(mealRemindersDue({ ptdReminderMode: 'off', ptdMealTimes: { dinner: '19:00' } }, at(TODAY, '20:30'), TZ), { ...none, date: TODAY });
  assert.deepEqual(mealRemindersDue({ ptdReminderMode: 'meals' }, at(TODAY, '08:00'), TZ), { ...none, date: TODAY });
  assert.deepEqual(mealRemindersDue({}, at(TODAY, '20:30'), TZ), { ...none, date: TODAY });
  assert.deepEqual(mealRemindersDue(meals({ breakfast: '08:00' }), at(TODAY, '08:00'), 'Not/AZone'), none);
  assert.deepEqual(mealRemindersDue(meals({ breakfast: '08:00' }), at(TODAY, '08:00'), undefined), none);
});

test('the evening save is due only on a day with nothing logged', () => {
  const S = meals({ dinner: '19:30' });   // evening save at 21:00
  const eve = (state, hhmm = '21:05', sent = null) => mealRemindersDue(state, at(TODAY, hhmm), TZ, sent).evening;
  assert.equal(eve(S, '20:59'), false);
  assert.equal(eve(S, '21:00'), true);
  assert.equal(eve(S, '21:15'), true);
  assert.equal(eve(S, '21:16'), false);
  assert.equal(eve({ ...S, workouts: [{ d: TODAY }] }), false);
  assert.equal(eve({ ...S, ptdFoodDays: ['2026-11-30', TODAY] }), false);
  // yesterday's meal and workout are not today's
  assert.equal(eve({ ...S, workouts: [{ d: '2026-11-30' }, null, { d: 7 }], ptdFoodDays: ['2026-11-30', 7] }), true);
  // shapes that are not lists are read as nothing logged, not thrown on
  assert.equal(eve({ ...S, workouts: {}, ptdFoodDays: 'x' }), true);
  assert.equal(loggedOn({ workouts: [{ d: TODAY }] }, TODAY), true);
  assert.equal(loggedOn({ ptdFoodDays: [TODAY] }, TODAY), true);
  assert.equal(loggedOn({}, TODAY), false);
  assert.equal(loggedOn(null, TODAY), false);
});

test('the evening save goes out at most once a day and only with reminders on', () => {
  const S = meals({ dinner: '19:30' });
  let due = mealRemindersDue(S, at(TODAY, '21:02'), TZ, { d: TODAY, k: ['dinner'] });
  assert.deepEqual({ meals: due.meals, evening: due.evening }, { meals: [], evening: true });
  const sent = noteSent({ d: TODAY, k: ['dinner'] }, due.date, ['evening']);
  assert.deepEqual(sent, { d: TODAY, k: ['dinner', 'evening'] });
  assert.equal(mealRemindersDue(S, at(TODAY, '21:03'), TZ, sent).evening, false);
  assert.equal(mealRemindersDue(S, at('2026-12-02', '21:03'), TZ, sent).evening, true);
  assert.equal(mealRemindersDue({ ...S, ptdReminderMode: 'off' }, at(TODAY, '21:02'), TZ).evening, false);
  assert.equal(mealRemindersDue({ ...S, ptdMealTimes: {} }, at(TODAY, '21:02'), TZ).evening, false);
  // one a day counts as reminders on: its evening save is at 20:00
  const daily = { ptdReminderMode: 'daily', ptdMealTimes: { daily: '09:00' } };
  assert.equal(mealRemindersDue(daily, at(TODAY, '20:01'), TZ).evening, true);
  // a dinner reminder too late to leave room for one: no evening save at all
  assert.equal(mealRemindersDue(meals({ dinner: '22:30' }), at(TODAY, '23:45'), TZ).evening, false);
});

test('no evening save on the member\'s flex day: nothing is at stake that day', () => {
  const S = meals({ dinner: '19:30' }, { ptdFlexDay: 2 });   // TODAY is a Tuesday
  assert.equal(mealRemindersDue(S, at(TODAY, '21:02'), TZ).evening, false);
  assert.equal(mealRemindersDue(S, at('2026-12-02', '21:02'), TZ).evening, true);
  assert.equal(mealRemindersDue({ ...S, ptdFlexDay: null }, at(TODAY, '21:02'), TZ).evening, true);
  assert.equal(mealRemindersDue({ ...S, ptdFlexDay: '2' }, at(TODAY, '21:02'), TZ).evening, true);
  // the meal reminders themselves still go out on a flex day
  assert.deepEqual(mealRemindersDue(S, at(TODAY, '19:31'), TZ).meals, ['dinner']);
});

test('which slots are open is answered from the plan alone, without the whole profile', () => {
  const plan = mealPlan(meals({ breakfast: '08:00', dinner: '19:30' }));
  const now = hhmm => localNow(at(TODAY, hhmm), TZ);
  assert.deepEqual(openSlots(plan, now('08:03'), null), ['breakfast']);
  assert.deepEqual(openSlots(plan, now('08:03'), { d: TODAY, k: ['breakfast'] }), []);
  assert.deepEqual(openSlots(plan, now('12:00'), null), []);
  assert.deepEqual(openSlots(plan, now('21:10'), null), ['evening']);
  assert.deepEqual(openSlots(plan, now('21:10'), { d: TODAY, k: ['evening'] }), []);
  assert.deepEqual(openSlots(plan, null, null), []);
  assert.deepEqual(openSlots({ slots: [], evening: null }, now('08:03'), null), []);
  assert.deepEqual(openSlots(plan, now('08:10'), null, 5), []);
});

// The cases frontend/src/lib/ptd-habit.test.js runs on habitWalk: the day the push names has to be
// the day the app shows once the meal is logged.
test('the day the evening save names is the streak once today is logged', () => {
  const day = (activeDays, today, flex = null) => streakDay({ ptdFoodDays: activeDays, ptdFlexDay: flex }, today);
  assert.equal(day([], '2026-11-30'), 1);                                   // nothing yet: today would be day 1
  assert.equal(day(run('2026-11-26', 4), '2026-11-30'), 5);                 // today open, 4 behind it
  assert.equal(day(run('2026-11-26', 5), '2026-11-30'), 5);                 // already logged: today is day 5
  assert.equal(day(['2026-11-26', '2026-11-27'], '2026-11-29'), 3);         // a missed day used a shield
  assert.equal(day(['2026-11-24'], '2026-11-27'), 2);                       // both shields used
  assert.equal(day(['2026-11-23'], '2026-11-27'), 1);                       // a third miss starts over
  assert.equal(day(['2026-11-25', '2026-11-26'], '2026-11-28', 5), 3);      // the flex day (a Friday) costs nothing
  assert.equal(day([...run('2026-11-01', 6), 'junk', null, '2027-01-01'], '2026-11-20'), 1);
  // a workout is an active day like a meal
  assert.equal(streakDay({ workouts: [{ d: '2026-11-29' }, { d: '2026-11-30' }, null], ptdFoodDays: ['2026-11-28'] }, '2026-12-01'), 4);
  assert.equal(streakDay(null, TODAY), 1);
  // and the answer of what is due carries it
  const S = meals({ dinner: '19:30' }, { ptdFoodDays: run('2026-11-27', 4) });
  assert.equal(mealRemindersDue(S, at(TODAY, '21:02'), TZ).day, 5);
});

// The restore cases of frontend/src/lib/ptd-habit.test.js and ptd-restore.test.js: a missed day
// won back by three meals the day after (S.ptdRestores) is covered, as habitWalk covers it.
test('a restored day is covered: the evening save names the streak the app shows', () => {
  // 20, 21 active; 22 a shield; 23 active; 24 the last shield; 25 active; 26 missed with none left
  const broke = ['2026-11-20', '2026-11-21', '2026-11-23', '2026-11-25'];
  assert.equal(streakDay({ ptdFoodDays: broke }, '2026-11-27'), 1);                    // without it: starts over
  const restored = { ptdFoodDays: broke, ptdRestores: [{ day: '2026-11-26', on: '2026-11-27' }] };
  assert.equal(streakDay(restored, '2026-11-27'), 5);                                  // the 4 days come back, today is day 5
  assert.equal(streakDay({ ...restored, ptdFoodDays: [...broke, '2026-11-27'] }, '2026-11-27'), 5);
  assert.equal(streakDay({ ...restored, ptdFoodDays: [...broke, '2026-11-27'] }, '2026-11-28'), 6);
  // an entry this rule did not make (not restored on the day after) covers nothing
  assert.equal(streakDay({ ptdFoodDays: broke, ptdRestores: [{ day: '2026-11-26', on: '2026-11-29' }] }, '2026-11-27'), 1);
  assert.equal(streakDay({ ptdFoodDays: broke, ptdRestores: 'junk' }, '2026-11-27'), 1);
  assert.equal(streakDay({ ptdFoodDays: broke, ptdRestores: [null, { day: 'x', on: 'y' }] }, '2026-11-27'), 1);
});

test('the words: the approved lines, the member\'s first name, plain English', () => {
  assert.deepEqual(mealReminderPush('en', 'breakfast', { name: 'Sara' }), { title: 'Breakfast', body: 'Morning, Sara. A photo of breakfast takes a few seconds.', tag: 'meal' });
  assert.deepEqual(mealReminderPush('en', 'evening', { day: 12 }), { title: 'Day 12', body: 'One meal to log and day 12 is safe.', tag: 'meal' });
  for (const kind of ['breakfast', 'lunch', 'dinner', 'daily', 'evening']) {
    for (const opts of [{ name: 'Sara', day: 12 }, { day: 1 }, {}, undefined]) {
      const p = mealReminderPush('en', kind, opts);
      assert.equal(p.tag, 'meal');   // one tag: a newer reminder replaces the older one
      assert.ok(p.title && p.body, kind);
      assert.doesNotMatch(p.title + p.body, /[\u2014\u2013{}]|undefined|NaN|null| {2}| [.,]/, `${kind} ${JSON.stringify(opts)}: ${p.title} / ${p.body}`);
      assert.ok(p.body.length <= 120, p.body);
    }
  }
  // every kind has its own line
  assert.equal(new Set(['breakfast', 'lunch', 'dinner', 'daily', 'evening'].map(k => mealReminderPush('en', k, { name: 'Sara', day: 3 }).body)).size, 5);
  // no name saved: the line reads on without one
  assert.equal(mealReminderPush('en', 'breakfast').body, 'Morning. A photo of breakfast takes a few seconds.');
  assert.equal(mealReminderPush('en', 'breakfast', { name: '   ' }).body, 'Morning. A photo of breakfast takes a few seconds.');
  assert.equal(mealReminderPush('en', 'breakfast', { name: 'sara@example.com' }).body, 'Morning. A photo of breakfast takes a few seconds.');
  assert.equal(mealReminderPush('en', 'breakfast', { name: 7 }).body, 'Morning. A photo of breakfast takes a few seconds.');
  // the first word of the name only, one line of plain text
  assert.equal(mealReminderPush('en', 'lunch', { name: ' Sara  Jane\nSmith ' }).body, mealReminderPush('en', 'lunch', { name: 'Sara' }).body);
  assert.match(mealReminderPush('en', 'dinner', { name: 'x'.repeat(80) }).body, /x{24}[^x]/);
  assert.doesNotMatch(mealReminderPush('en', 'dinner', { name: 'x'.repeat(80) }).body, /x{25}/);
  // a streak of nothing has no day worth naming
  assert.equal(mealReminderPush('en', 'evening', { day: 1 }).body, 'One meal to log and today counts.');
  assert.equal(mealReminderPush('en', 'evening').body, 'One meal to log and today counts.');
  assert.equal(mealReminderPush('en', 'evening', { day: 2 }).body, 'One meal to log and day 2 is safe.');
  // English for every language for now, and a kind that is not one falls back to the one-a-day line
  assert.deepEqual(mealReminderPush('pt-BR', 'lunch', { name: 'Sara' }), mealReminderPush('en', 'lunch', { name: 'Sara' }));
  assert.equal(mealReminderPush('en', 'brunch', { name: 'Sara' }).body, mealReminderPush('en', 'daily', { name: 'Sara' }).body);
});

// Who is who in the server test: one owed, and one for every reason not to send.
const PEOPLE = {
  u_meals: { state: meals({ breakfast: '08:00', dinner: '19:30' }, { ptdName: 'Sara', ptdFoodDays: ['2026-11-30'] }) },
  u_logged: { state: meals({ dinner: '19:30' }, { workouts: [{ id: 'w1', d: TODAY, start: 1, end: 2, entries: [] }] }) },
  u_off: { state: { ptdReminderMode: 'off', ptdMealTimes: { breakfast: '08:00', dinner: '19:30' }, reminder: { tz: TZ } } },
  u_nozone: { state: { ptdReminderMode: 'meals', ptdMealTimes: { breakfast: '08:00', dinner: '19:30' } } },
  u_disabled: { state: meals({ breakfast: '08:00', dinner: '19:30' }), user: { disabled: true } },
  u_nosub: { state: meals({ breakfast: '08:00', dinner: '19:30' }), nosub: true },
};
const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const wait = ms => new Promise(r => setTimeout(r, ms));
const firings = (log, uid = '\\S+') => (log.replace(/\x1b\[[0-9;]*m/g, '').match(new RegExp(`meal reminder firing ${uid} \\S+`, 'g')) || []);

async function startServer(t, dataDir) {
  const child = spawn(process.execPath, ['--import', './test/fake-clock.mjs', 'server.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: { ...process.env, TZ: 'UTC', PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost', REMINDER_TICK_MS: '100' },
  });
  const h = { child, log: '' };
  child.stdout.on('data', d => h.log += d);
  child.stderr.on('data', d => h.log += d);
  t.after(() => child.kill('SIGKILL'));
  await boundPort(child, () => h.log);
  h.at = now => new Promise(resolve => {
    const done = m => { if (m && m.now === now) { child.off('message', done); resolve(); } };
    child.on('message', done);
    child.send({ now });
  });
  // The clock moves to `now`, then the tick gets time to send `n` reminders and several more
  // ticks to send one too many.
  h.until = async (now, n) => {
    const before = firings(h.log).length;
    await h.at(now);
    for (const end = Date.now() + 15000; Date.now() < end && firings(h.log).length < before + n;) await wait(50);
    await wait(700);
    return firings(h.log).slice(before);
  };
  h.stop = () => new Promise(resolve => { child.once('exit', resolve); child.kill('SIGKILL'); });
  return h;
}

test('the server tick sends each meal reminder and the evening save once, only to whoever is owed one', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-meal-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const created = new Date().toISOString();
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({
    users: Object.entries(PEOPLE).map(([id, p]) => ({ id, name: id, created, ...(p.user || {}) })), creds: [], invites: [],
    subs: Object.entries(PEOPLE).filter(([, p]) => !p.nosub).map(([id]) => ({ userId: id, endpoint: `https://localhost/${id}`, keys: { p256dh: 'p', auth: 'a' }, created })),
  }));
  for (const [id, p] of Object.entries(PEOPLE)) fs.writeFileSync(path.join(dataDir, `state-${id}.json`), JSON.stringify(p.state));
  const lastMeal = uid => JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).users.find(u => u.id === uid).lastMeal;
  let h = await startServer(t, dataDir);

  // Before breakfast: nothing.
  assert.deepEqual(await h.until(at(TODAY, '07:50'), 0), [], h.log);
  // 08:03 in Dubai: the breakfast reminder, once, however many ticks go by.
  assert.deepEqual(await h.until(at(TODAY, '08:03'), 1), ['meal reminder firing u_meals breakfast'], h.log);
  assert.deepEqual(lastMeal('u_meals'), { d: TODAY, k: ['breakfast'] });
  // A restart inside the window does not send it again: the record was written before the send.
  await h.stop();
  h = await startServer(t, dataDir);
  assert.deepEqual(await h.until(at(TODAY, '08:10'), 0), [], h.log);
  // Dinner, for the two with a zone and a subscription who asked for it.
  assert.deepEqual((await h.until(at(TODAY, '19:31'), 2)).sort(), ['meal reminder firing u_logged dinner', 'meal reminder firing u_meals dinner'], h.log);
  // 21:02: the evening save for the one with nothing logged today, and not for the one who trained.
  assert.deepEqual(await h.until(at(TODAY, '21:02'), 1), ['meal reminder firing u_meals evening'], h.log);
  assert.deepEqual(lastMeal('u_meals'), { d: TODAY, k: ['breakfast', 'dinner', 'evening'] });
  assert.deepEqual(lastMeal('u_logged'), { d: TODAY, k: ['dinner'] });
  // The next day starts clean. A meal logged on it (the app remembers the day) keeps that evening
  // quiet, and the one whose workout was yesterday is the one with nothing logged now.
  fs.writeFileSync(path.join(dataDir, 'state-u_meals.json'), JSON.stringify({ ...PEOPLE.u_meals.state, ptdFoodDays: ['2026-11-30', TODAY, '2026-12-02'], _ts: 2 }));
  assert.deepEqual(await h.until(at('2026-12-02', '08:01'), 1), ['meal reminder firing u_meals breakfast'], h.log);
  assert.deepEqual(await h.until(at('2026-12-02', '21:05'), 1), ['meal reminder firing u_logged evening'], h.log);
  assert.deepEqual(lastMeal('u_meals'), { d: '2026-12-02', k: ['breakfast'] });
  assert.deepEqual(lastMeal('u_logged'), { d: '2026-12-02', k: ['evening'] });
  for (const uid of ['u_off', 'u_nozone', 'u_disabled', 'u_nosub']) assert.deepEqual(firings(h.log, uid), [], uid + '\n' + h.log);
  assert.equal(h.child.exitCode, null, h.log);
});
