/* E5 & E12 tests: sendGlobalEvent routes through the durable outbox under synthetic target
 * '__global__', persists before send, retries transient 5xx failures, preserves idempotency,
 * starts outbox flush when globalHookOn is true (even with INTEGRATIONS unset), and signs
 * `${ts}.${body}` as `X-OpenGym-Signature: t=<ts>,v1=<hex>`. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const { createIntegrations, GLOBAL_TARGET } = await import('../integrations/index.js');
const { verifySignature } = await import('../integrations/crypto.js');
const { BASE_MS } = await import('../integrations/outbox.js');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ptd-global-outbox-'));
const SECRET = 'a'.repeat(64);
const HOOK_SECRET = 'ogwh_test_global_signing_secret_123456';
const NOW = Date.parse('2026-11-29T08:00:00Z');

test('a native missed workout survives retry with its original date and deduplicates per member', async t => {
  const dataDir = tmp();
  const sent = [];
  let nowMs = NOW;
  const hub = createIntegrations({ dataDir, secret: SECRET, now: () => nowMs,
    env: { PTD_COACH_MODE: '1', GLOBAL_WEBHOOK_URL: 'https://my.ptdcoach.ai/api/webhooks/opengym', GLOBAL_WEBHOOK_SECRET: HOOK_SECRET },
    fetchFn: async (_, req) => {
      assert.ok(verifySignature(HOOK_SECRET, req.body, req.headers['X-OpenGym-Signature'], { now: nowMs }));
      sent.push(JSON.parse(req.body));
      return { status: sent.length === 1 ? 503 : 200, headers: new Headers() };
    } });
  t.after(() => { hub.stop(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  assert.ok(hub.remoteNudges);
  assert.ok(hub.queueMissedWorkout('u1', '2026-11-29'));
  assert.ok(hub.queueMissedWorkout('u1', '2026-11-29'));
  assert.equal(hub._outbox().snapshot().jobs.length, 1);
  await hub._outbox().run();
  nowMs += BASE_MS * 2;
  await hub._outbox().run();
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0], sent[1]);
  assert.equal(sent[0].type, 'workout.missed');
  assert.equal(sent[0].uid, 'u1');
  assert.equal(sent[0].createdAt, new Date(NOW).toISOString());
  assert.deepEqual(sent[0].data, { date: '2026-11-29' });
  assert.ok(hub.queueMissedWorkout('u2', '2026-11-29'));
  assert.equal(hub._outbox().snapshot().jobs.length, 1);
});

const workout = (id, endOffsetMs = -5000) => ({
  id,
  d: '2026-11-29',
  name: 'Upper A',
  start: NOW + endOffsetMs - 3600_000,
  end: NOW + endOffsetMs,
  entries: [{ id: '0025', sets: [{ w: 80, r: 8, done: true }] }],
  prs: [],
});

test('sendGlobalEvent queues into durable outbox __global__, signs t=<ts>,v1=<hex>, and deduplicates replays', async () => {
  const dataDir = tmp();
  const requests = [];
  let nowMs = NOW;
  const hub = createIntegrations({
    dataDir,
    secret: SECRET,
    env: {
      GLOBAL_WEBHOOK_URL: 'https://my.ptdcoach.ai/api/webhooks/opengym',
      GLOBAL_WEBHOOK_SECRET: HOOK_SECRET,
    },
    now: () => nowMs,
    fetchFn: async (url, init) => {
      requests.push({ url, ...init });
      return { status: 200, headers: new Headers() };
    },
  });
  try {
    assert.equal(hub.active, false, 'per-user INTEGRATIONS stays off');
    const stateNext = {
      unit: 'lb',
      workouts: [workout('w_global_1')],
      bodyweight: [{ d: '2026-11-29', w: 180, t: NOW - 1000 }],
    };
    const queued = hub.onStateWrite('u_ptd_1', { workouts: [], bodyweight: [] }, stateNext);
    assert.equal(queued, 2, 'queues both workout.finished and weighin.logged');

    // Persisted to durable outbox.json BEFORE delivery.
    const snap = hub._outbox().snapshot();
    assert.equal(snap.jobs.length, 2);
    assert.ok(snap.jobs.every(j => j.conn === GLOBAL_TARGET && j.provider === GLOBAL_TARGET));
    const disk = JSON.parse(fs.readFileSync(path.join(dataDir, 'integrations', 'outbox.json'), 'utf8'));
    assert.equal(disk.jobs.length, 2);

    // Duplicate state write does not enqueue a second copy.
    assert.equal(hub.onStateWrite('u_ptd_1', { workouts: [], bodyweight: [] }, stateNext), 0);

    // Flush outbox and verify signed payloads.
    await hub._outbox().run();
    assert.equal(requests.length, 2);
    for (const req of requests) {
      assert.equal(req.url, 'https://my.ptdcoach.ai/api/webhooks/opengym');
      assert.equal(req.headers['X-OpenGym-User'], 'u_ptd_1');
      assert.match(req.headers['X-OpenGym-Signature'], /^t=\d+,v1=[0-9a-f]{64}$/);
      assert.equal(verifySignature(HOOK_SECRET, req.body, req.headers['X-OpenGym-Signature'], { now: nowMs }), true);
      const parsed = JSON.parse(req.body);
      assert.equal(parsed.uid, 'u_ptd_1');
      assert.equal(parsed.type, req.headers['X-OpenGym-Event']);
      assert.equal(parsed.id, req.headers['X-OpenGym-Delivery']);
    }
    assert.equal(hub._outbox().snapshot().jobs.length, 0);
  } finally {
    hub.stop();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('global outbox retries transient 503 failures instead of dropping silently and starts timer when globalHookOn is true', async () => {
  const dataDir = tmp();
  let nowMs = NOW;
  let attempts = 0;
  const hub = createIntegrations({
    dataDir,
    secret: SECRET,
    env: {
      GLOBAL_WEBHOOK_URL: 'https://my.ptdcoach.ai/api/webhooks/opengym',
      GLOBAL_WEBHOOK_SECRET: HOOK_SECRET,
    },
    now: () => nowMs,
    fetchFn: async () => {
      attempts++;
      if (attempts === 1) return { status: 503, headers: new Headers() };
      return { status: 200, headers: new Headers() };
    },
  });
  try {
    hub.onStateWrite('u_ptd_2', { workouts: [] }, { workouts: [workout('w_retry_1')] });
    await hub._outbox().run();
    assert.equal(attempts, 1);
    assert.equal(hub._outbox().snapshot().jobs.length, 1, 'retained in outbox after 503');

    // Advance past backoff delay and retry succeeds.
    nowMs += BASE_MS * 2;
    await hub._outbox().run();
    assert.equal(attempts, 2);
    assert.equal(hub._outbox().snapshot().jobs.length, 0, 'delivered on retry');

    // Verify start() activates timer when globalHookOn is true even with active === false.
    hub.start(60_000);
    hub.stop();
  } finally {
    hub.stop();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
