// The comeback note (comeback.js): one push after three full quiet days on the member's own
// clock, in the daytime, once per quiet spell, and its words (push-messages.js). The last test
// runs the tick of a real server.js, as test/meal-reminder.test.js does: its subscriptions point
// at localhost, which the push agent refuses, so the log line before the send is what is counted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';
import { QUIET_DAYS, COMEBACK_FROM, COMEBACK_UNTIL, comebackWindowOpen, lastActive, comebackDue, noteComeback } from '../comeback.js';
import { comebackPush } from '../push-messages.js';

const TZ = 'Asia/Dubai';   // UTC+4 all year, so a wall time below is one fixed instant
const at = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+04:00`);
const TODAY = '2026-12-01';
const food = (days, more = {}) => ({ ptdFoodDays: days, reminder: { tz: TZ }, ...more });

test('three full quiet days, owed in the daytime', () => {
  assert.equal(QUIET_DAYS, 3);
  assert.equal(COMEBACK_FROM, '10:00');
  assert.equal(COMEBACK_UNTIL, '18:00');
  assert.equal(comebackWindowOpen('09:59'), false);
  assert.equal(comebackWindowOpen('10:00'), true);
  assert.equal(comebackWindowOpen('18:00'), true);
  assert.equal(comebackWindowOpen('18:01'), false);
  assert.equal(comebackWindowOpen('nope'), false);
});

test('the last active day: a workout or a meal day, up to today, junk ignored', () => {
  assert.equal(lastActive(food(['2026-11-20', '2026-11-27']), TODAY), '2026-11-27');
  assert.equal(lastActive({ workouts: [{ d: '2026-11-28' }, null, { d: 7 }], ptdFoodDays: ['2026-11-20'] }, TODAY), '2026-11-28');
  // a date after today (a clock that was wrong once, a hand edit) does not count
  assert.equal(lastActive(food(['2026-11-25', '2027-01-01']), TODAY), '2026-11-25');
  assert.equal(lastActive(food(['junk', null, 5, '2026-13-99x']), TODAY), null);
  assert.equal(lastActive(null, TODAY), null);
  assert.equal(lastActive({ workouts: 'x', ptdFoodDays: {} }, TODAY), null);
});

test('owed once the three days before today were all quiet', () => {
  // last active Nov 27: Nov 28, 29 and 30 were quiet
  assert.deepEqual(comebackDue(food(['2026-11-27']), at(TODAY, '10:00'), TZ, null), { date: TODAY, spell: '2026-11-27' });
  assert.deepEqual(comebackDue({ workouts: [{ d: '2026-11-20' }], reminder: { tz: TZ } }, at(TODAY, '17:59'), TZ, null), { date: TODAY, spell: '2026-11-20' });
  // only two full quiet days (Nov 29 and 30)
  assert.equal(comebackDue(food(['2026-11-28']), at(TODAY, '12:00'), TZ, null), null);
  // something logged today: they are back already
  assert.equal(comebackDue(food(['2026-11-20', TODAY]), at(TODAY, '12:00'), TZ, null), null);
  // outside the daytime window
  assert.equal(comebackDue(food(['2026-11-27']), at(TODAY, '09:59'), TZ, null), null);
  assert.equal(comebackDue(food(['2026-11-27']), at(TODAY, '18:01'), TZ, null), null);
});

test('a brand new member is not quiet, and without a zone nothing is owed', () => {
  assert.equal(comebackDue({ reminder: { tz: TZ } }, at(TODAY, '12:00'), TZ, null), null);
  assert.equal(comebackDue(food([]), at(TODAY, '12:00'), TZ, null), null);
  assert.equal(comebackDue(food(['2027-03-01']), at(TODAY, '12:00'), TZ, null), null);
  for (const tz of [undefined, null, '', 'Not/AZone']) assert.equal(comebackDue(food(['2026-11-20']), at(TODAY, '12:00'), tz, null), null, String(tz));
});

test('one note per quiet spell, and a new spell after they were active again', () => {
  const S = food(['2026-11-27']);
  const due = comebackDue(S, at(TODAY, '10:00'), TZ, null);
  const rec = noteComeback(due.date, due.spell);
  assert.deepEqual(rec, { a: '2026-11-27', d: TODAY });
  assert.equal(comebackDue(S, at(TODAY, '11:00'), TZ, rec), null);
  // still quiet the next days: the same spell, nothing more
  assert.equal(comebackDue(S, at('2026-12-02', '12:00'), TZ, rec), null);
  assert.equal(comebackDue(S, at('2026-12-09', '12:00'), TZ, rec), null);
  // active on Dec 2, then quiet Dec 3, 4 and 5: a new spell on Dec 6
  const back = food(['2026-11-27', '2026-12-02']);
  assert.equal(comebackDue(back, at('2026-12-05', '12:00'), TZ, rec), null);
  assert.deepEqual(comebackDue(back, at('2026-12-06', '12:00'), TZ, rec), { date: '2026-12-06', spell: '2026-12-02' });
  // a record that is not one counts as nothing sent
  for (const junk of [undefined, 'x', 7, [], { d: TODAY }]) {
    assert.deepEqual(comebackDue(S, at(TODAY, '10:00'), TZ, junk), { date: TODAY, spell: '2026-11-27' }, JSON.stringify(junk));
  }
});

test('the words: a greeting with the first name, nothing to catch up on', () => {
  const body = 'Nothing to catch up on. One short session and one meal photo is all today needs.';
  assert.deepEqual(comebackPush('en', { name: 'Sara' }), { title: 'Good to see you, Sara', body, tag: 'comeback' });
  assert.deepEqual(comebackPush('en', { name: ' Sara  Jane\nSmith ' }), { title: 'Good to see you, Sara', body, tag: 'comeback' });
  for (const name of [undefined, '', '   ', 'sara@example.com', 7, null]) {
    assert.deepEqual(comebackPush('en', { name }), { title: 'Good to see you', body, tag: 'comeback' }, String(name));
  }
  assert.deepEqual(comebackPush('en'), { title: 'Good to see you', body, tag: 'comeback' });
  // English for every language for now, as the meal reminders
  assert.deepEqual(comebackPush('pt-BR', { name: 'Sara' }), comebackPush('en', { name: 'Sara' }));
  const p = comebackPush('en', { name: 'x'.repeat(80) });
  assert.doesNotMatch(p.title + p.body, /[—–{}]|undefined|null/);
  assert.equal(p.title, 'Good to see you, ' + 'x'.repeat(24));   // a long name is cut, as in the meal reminders
  assert.ok(p.body.length <= 120);
});

// Who is who in the server test: one owed, and one for every reason not to send.
const PEOPLE = {
  u_quiet: { state: food(['2026-11-27'], { ptdName: 'Sara' }) },
  u_new: { state: food([]) },
  // two quiet days on Dec 1; the Dec 4 day is ahead of the clock until the clock gets there
  u_recent: { state: food(['2026-11-29', '2026-12-04']) },
  u_nozone: { state: { ptdFoodDays: ['2026-11-20'] } },
  u_nosub: { state: food(['2026-11-20']), nosub: true },
  u_disabled: { state: food(['2026-11-20']), user: { disabled: true } },
};
const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const wait = ms => new Promise(r => setTimeout(r, ms));
const firings = (log, uid = '\\S+') => (log.replace(/\x1b\[[0-9;]*m/g, '').match(new RegExp(`comeback note firing ${uid} \\S+`, 'g')) || []);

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

test('the server tick sends the comeback note once per quiet spell, only to whoever is owed one', async t => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-comeback-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const created = new Date().toISOString();
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({
    users: Object.entries(PEOPLE).map(([id, p]) => ({ id, name: id, created, ...(p.user || {}) })), creds: [], invites: [],
    subs: Object.entries(PEOPLE).filter(([, p]) => !p.nosub).map(([id]) => ({ userId: id, endpoint: `https://localhost/${id}`, keys: { p256dh: 'p', auth: 'a' }, created })),
  }));
  for (const [id, p] of Object.entries(PEOPLE)) fs.writeFileSync(path.join(dataDir, `state-${id}.json`), JSON.stringify(p.state));
  const userOf = uid => JSON.parse(fs.readFileSync(path.join(dataDir, 'db.json'), 'utf8')).users.find(u => u.id === uid);
  let h = await startServer(t, dataDir);

  assert.deepEqual(await h.until(at(TODAY, '09:50'), 0), [], h.log);
  assert.deepEqual(await h.until(at(TODAY, '10:04'), 1), ['comeback note firing u_quiet 2026-11-27'], h.log);
  assert.deepEqual(userOf('u_quiet').comeback, { a: '2026-11-27', d: TODAY });
  assert.deepEqual(userOf('u_quiet').pushDay, { d: TODAY, n: 1 });   // it counts toward the daily cap
  // A restart the same day does not send it again: the record was written before the send.
  await h.stop();
  h = await startServer(t, dataDir);
  assert.deepEqual(await h.until(at(TODAY, '14:00'), 0), [], h.log);
  // Still quiet the next day: the same spell, nothing more.
  assert.deepEqual(await h.until(at('2026-12-02', '11:00'), 0), [], h.log);
  // Active on Dec 2, quiet Dec 3 to 5: a new spell, a new note on Dec 6.
  fs.writeFileSync(path.join(dataDir, 'state-u_quiet.json'), JSON.stringify({ ...PEOPLE.u_quiet.state, ptdFoodDays: ['2026-11-27', '2026-12-02'], _ts: 2 }));
  assert.deepEqual(await h.until(at('2026-12-05', '11:00'), 0), [], h.log);
  assert.deepEqual(await h.until(at('2026-12-06', '11:00'), 1), ['comeback note firing u_quiet 2026-12-02'], h.log);
  assert.deepEqual(userOf('u_quiet').comeback, { a: '2026-12-02', d: '2026-12-06' });
  for (const uid of ['u_new', 'u_recent', 'u_nozone', 'u_nosub', 'u_disabled']) assert.deepEqual(firings(h.log, uid), [], uid + '\n' + h.log);
  assert.equal(h.child.exitCode, null, h.log);
});
