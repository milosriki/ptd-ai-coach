// The daily cap (push-cap.js): at most three reminder-type pushes a member gets on one day of
// their own clock. The rule is pure and tested first; the last test runs the tick of a real
// server.js (as test/meal-reminder.test.js does) to show the count is shared by every tick and
// that the reminders the member set go before the nudges. Its subscriptions point at localhost,
// which the push agent refuses: the send fails locally and quietly, and the log lines are counted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';
import { DAILY_PUSH_CAP, COUNTED_PUSHES, pushDay, pushesLeft, takePushes } from '../push-cap.js';

const TZ = 'Asia/Dubai';   // UTC+4 all year, so a wall time below is one fixed instant
const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+04:00`);
const TODAY = '2026-12-01';

test('three a day, and exactly these pushes count', () => {
  assert.equal(DAILY_PUSH_CAP, 3);
  assert.deepEqual([...COUNTED_PUSHES].sort(), ['breakfast', 'checkin', 'comeback', 'daily', 'dinner', 'evening', 'lunch', 'nudge', 'review', 'workout']);
});

test('the day is the member\'s own, and UTC without a zone that reads', () => {
  assert.equal(pushDay(at(TODAY, '00:30'), TZ), TODAY);          // 20:30 UTC the day before
  assert.equal(pushDay(at(TODAY, '23:59'), TZ), TODAY);
  assert.equal(pushDay(at(TODAY, '00:30'), undefined), '2026-11-30');
  assert.equal(pushDay(at(TODAY, '00:30'), 'Not/AZone'), '2026-11-30');
  assert.equal(pushDay(at(TODAY, '00:30'), ''), '2026-11-30');
});

test('what is left today: another day\'s record or one that is not a record is nothing used', () => {
  assert.equal(pushesLeft(null, TODAY), 3);
  assert.equal(pushesLeft({ d: TODAY, n: 1 }, TODAY), 2);
  assert.equal(pushesLeft({ d: TODAY, n: 3 }, TODAY), 0);
  assert.equal(pushesLeft({ d: TODAY, n: 9 }, TODAY), 0);
  assert.equal(pushesLeft({ d: '2026-11-30', n: 3 }, TODAY), 3);
  for (const junk of [undefined, 'x', 7, [], { d: TODAY }, { d: TODAY, n: 'x' }, { d: TODAY, n: -2 }, { d: TODAY, n: 1.5 }, { n: 3 }]) {
    assert.equal(pushesLeft(junk, TODAY), 3, JSON.stringify(junk));
  }
});

test('a counted push spends one, and the record is for today only', () => {
  assert.deepEqual(takePushes(null, TODAY, ['breakfast']), { send: ['breakfast'], skip: [], rec: { d: TODAY, n: 1 } });
  assert.deepEqual(takePushes({ d: TODAY, n: 1 }, TODAY, ['lunch', 'dinner']), { send: ['lunch', 'dinner'], skip: [], rec: { d: TODAY, n: 3 } });
  // yesterday's three do not carry over
  assert.deepEqual(takePushes({ d: '2026-11-30', n: 3 }, TODAY, ['breakfast']), { send: ['breakfast'], skip: [], rec: { d: TODAY, n: 1 } });
  // the record handed in is not changed: the caller decides when to keep the new one
  const rec = { d: TODAY, n: 1 };
  takePushes(rec, TODAY, ['lunch']);
  assert.deepEqual(rec, { d: TODAY, n: 1 });
});

test('at the cap the push is skipped, not kept for later', () => {
  assert.deepEqual(takePushes({ d: TODAY, n: 3 }, TODAY, ['lunch']), { send: [], skip: ['lunch'], rec: { d: TODAY, n: 3 } });
  assert.deepEqual(takePushes({ d: TODAY, n: 2 }, TODAY, ['dinner', 'evening']), { send: ['dinner'], skip: ['evening'], rec: { d: TODAY, n: 3 } });
  // the next day starts from nothing; nothing skipped yesterday is waiting in it
  assert.deepEqual(takePushes({ d: TODAY, n: 3 }, '2026-12-02', ['breakfast']), { send: ['breakfast'], skip: [], rec: { d: '2026-12-02', n: 1 } });
});

test('when several are owed at once the meals and the workout go before the nudges', () => {
  const r = takePushes({ d: TODAY, n: 0 }, TODAY, ['nudge', 'comeback', 'evening', 'checkin', 'dinner', 'workout']);
  assert.deepEqual(r.send, ['dinner', 'workout', 'checkin']);
  assert.deepEqual(r.skip, ['nudge', 'comeback', 'evening']);
  assert.deepEqual(takePushes({ d: TODAY, n: 2 }, TODAY, ['evening', 'workout']).send, ['workout']);
  assert.deepEqual(takePushes({ d: TODAY, n: 2 }, TODAY, ['review', 'lunch']).send, ['lunch']);
});

test('what the member triggered, the rest timer and the wrapped push are never counted or blocked', () => {
  for (const kind of ['rest-timer', 'test', 'wrapped', 'trainer-comment', 'coach-proposal']) {
    assert.equal(COUNTED_PUSHES.includes(kind), false, kind);
    assert.deepEqual(takePushes({ d: TODAY, n: 3 }, TODAY, [kind]), { send: [kind], skip: [], rec: { d: TODAY, n: 3 } }, kind);
    assert.deepEqual(takePushes(null, TODAY, [kind]).rec, { d: TODAY, n: 0 }, kind);
  }
  // mixed with counted ones, the free ones go out and do not use the room
  assert.deepEqual(takePushes({ d: TODAY, n: 2 }, TODAY, ['rest-timer', 'nudge', 'lunch']), { send: ['rest-timer', 'lunch'], skip: ['nudge'], rec: { d: TODAY, n: 3 } });
});

// The server: one member owed four pushes on one day, and one owed three.
const meals = (times, more = {}) => ({ ptdReminderMode: 'meals', ptdMealTimes: times, ...more });
const PEOPLE = {
  // breakfast 08:00, dinner 18:30, then the evening save and the workout reminder both at 20:00
  u_cap: { state: meals({ breakfast: '08:00', dinner: '18:30' }, {
    reminder: { on: true, tz: TZ, time: '20:00' }, routines: [{ id: 'r1', name: 'Push' }], dayPlan: { [TODAY]: 'r1', '2026-12-02': 'r1' },
  }) },
  // the same meals and no workout reminder: three in all, so the evening save goes out
  u_three: { state: meals({ breakfast: '08:00', dinner: '18:30' }, { reminder: { tz: TZ } }) },
};
const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const wait = ms => new Promise(r => setTimeout(r, ms));
const LINE = /^(?:meal reminder firing|reminder firing|push cap reached) \S+ \S+$/gm;
const lines = log => log.replace(/\x1b\[[0-9;]*m/g, '').match(LINE) || [];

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
  // The clock moves to `now`, then the tick gets time to log `n` lines and several more ticks to
  // log one too many.
  h.until = async (now, n) => {
    const before = lines(h.log).length;
    await h.at(now);
    for (const end = Date.now() + 15000; Date.now() < end && lines(h.log).length < before + n;) await wait(50);
    await wait(700);
    return lines(h.log).slice(before);
  };
  return h;
}

test('the server: every tick spends from one count, and the workout goes before the evening save', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-cap-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const created = new Date().toISOString();
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({
    users: Object.keys(PEOPLE).map(id => ({ id, name: id, created })), creds: [], invites: [],
    subs: Object.keys(PEOPLE).map(id => ({ userId: id, endpoint: `https://localhost/${id}`, keys: { p256dh: 'p', auth: 'a' }, created })),
  }));
  for (const [id, p] of Object.entries(PEOPLE)) fs.writeFileSync(path.join(dataDir, `state-${id}.json`), JSON.stringify(p.state));
  const userOf = uid => JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).users.find(u => u.id === uid);
  const h = await startServer(t, dataDir);

  assert.deepEqual((await h.until(at(TODAY, '08:03'), 2)).sort(), ['meal reminder firing u_cap breakfast', 'meal reminder firing u_three breakfast'], h.log);
  assert.deepEqual(userOf('u_cap').pushDay, { d: TODAY, n: 1 });
  assert.deepEqual((await h.until(at(TODAY, '18:33'), 2)).sort(), ['meal reminder firing u_cap dinner', 'meal reminder firing u_three dinner'], h.log);
  // 20:02: the workout reminder and the evening save are both owed to u_cap, with room for one.
  // The workout goes; the evening save is skipped, and not tried again on a later tick.
  assert.deepEqual((await h.until(at(TODAY, '20:02'), 3)).sort(), [
    'meal reminder firing u_three evening', 'push cap reached u_cap evening', 'reminder firing u_cap r1',
  ], h.log);
  assert.deepEqual(userOf('u_cap').pushDay, { d: TODAY, n: 3 });
  assert.deepEqual(userOf('u_three').pushDay, { d: TODAY, n: 3 });
  assert.deepEqual(userOf('u_cap').lastMeal, { d: TODAY, k: ['breakfast', 'dinner', 'evening'] });
  assert.equal(userOf('u_cap').lastReminder, TODAY);
  assert.deepEqual(await h.until(at(TODAY, '20:10'), 0), [], h.log);
  // The next day starts from nothing.
  assert.deepEqual((await h.until(at('2026-12-02', '08:01'), 2)).sort(), ['meal reminder firing u_cap breakfast', 'meal reminder firing u_three breakfast'], h.log);
  assert.deepEqual(userOf('u_cap').pushDay, { d: '2026-12-02', n: 1 });
  assert.equal(h.child.exitCode, null, h.log);
});
