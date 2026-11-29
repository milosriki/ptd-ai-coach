/* Direct mobile ID-token exchange (`POST /api/oidc/app/exchange`): verifies that a short-lived,
   single-use RS256 ID token signed by the configured OIDC provider logs the phone straight in
   without a second browser login, while rejecting replays, long-TTL web tokens, bad nonces,
   wrong signatures, and unauthorized groups. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';
import { signJwt, startMockOidc } from './mock-oidc.mjs';
import { verifySignature } from '../integrations/crypto.js';

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = crypto.randomBytes(32).toString('hex');

async function setup(t, { env = {}, memberService = false } = {}) {
  const mock = await startMockOidc({ clientId: 'ptdcoach-zone-a' });
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-oidc-direct-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({ users: [], creds: [], subs: [], invites: [] }));
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost',
      TRUST_PROXY: '1', AUDIT_LOG: '1', OIDC_ISSUER: mock.issuer, OIDC_CLIENT_ID: mock.clientId,
      OIDC_CLIENT_SECRET: mock.clientSecret, OIDC_ALLOWED_GROUPS: 'ptd-member',
      OIDC_LINK_BY_EMAIL: '1', ...(memberService ? { PTD_BRAIN_URL: mock.issuer, GLOBAL_WEBHOOK_SECRET: SECRET } : {}), ...env
    }
  });
  let log = '';
  child.stdout.on('data', d => log += d);
  child.stderr.on('data', d => log += d);
  t.after(async () => { child.kill('SIGKILL'); await mock.close(); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const api = `http://127.0.0.1:${await boundPort(child, () => log)}`;
  const exchange = async (id_token, ip = '198.51.100.55') => {
    const r = await fetch(api + '/api/oidc/app/exchange', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'capacitor://localhost',
        'X-Forwarded-For': ip,
      },
      body: JSON.stringify({ id_token }),
    });
    return { status: r.status, body: await r.json() };
  };
  return { api, mock, exchange };
}

function makeDirectToken(mock, overrides = {}, keyOverride = null) {
  const nowSec = Math.floor(Date.now() / 1000);
  return signJwt({
    iss: mock.issuer,
    sub: 'user-ptd-1',
    aud: mock.clientId,
    iat: nowSec,
    exp: nowSec + 120,
    jti: crypto.randomUUID(),
    nonce: 'ptd-mobile-direct',
    email: 'member@ptdcoach.ai',
    email_verified: true,
    name: 'Milos',
    groups: ['ptd-member'],
    ...overrides,
  }, { key: keyOverride || mock.key });
}

test('POST /api/oidc/app/exchange: happy path from capacitor origin, then rejects replay', async t => {
  const { api, mock, exchange } = await setup(t);
  const idToken = makeDirectToken(mock);

  const first = await exchange(idToken);
  assert.equal(first.status, 200);
  assert.ok(first.body.token, 'returns bearer session token');
  assert.equal(first.body.user.name, 'Milos');

  // Bearer token works against GET /api/me immediately
  const meRes = await fetch(api + '/api/me', {
    headers: { Authorization: `Bearer ${first.body.token}` },
  });
  assert.equal(meRes.status, 200);
  const me = await meRes.json();
  assert.equal(me.user.id, first.body.user.id);

  // Replaying the exact same single-use id_token (same jti) fails closed with 400
  const replay = await exchange(idToken);
  assert.equal(replay.status, 400);
  assert.equal(replay.body.code, 'oidc-invalid');
});

test('POST /api/oidc/app/exchange: rejects long-TTL web tokens, bad nonce, rogue signature, and missing group', async t => {
  const { mock, exchange } = await setup(t);
  const nowSec = Math.floor(Date.now() / 1000);

  // 1-hour web ID token rejected (max 300s)
  const longLived = makeDirectToken(mock, { iat: nowSec, exp: nowSec + 3600 });
  assert.equal((await exchange(longLived, '198.51.100.60')).status, 400);

  // Wrong nonce rejected
  const wrongNonce = makeDirectToken(mock, { nonce: 'some-web-nonce' });
  assert.equal((await exchange(wrongNonce, '198.51.100.61')).status, 400);

  // Rogue signing key rejected
  const forged = makeDirectToken(mock, {}, mock.rogue);
  assert.equal((await exchange(forged, '198.51.100.62')).status, 400);

  // Unauthorized group rejected with 403
  const noGroup = makeDirectToken(mock, { sub: 'user-no-group', email: 'nope@ptdcoach.ai', groups: ['other'] });
  const denied = await exchange(noGroup, '198.51.100.63');
  assert.equal(denied.status, 403);
  assert.equal(denied.body.code, 'group');
});

test('PTD native sign-in waits for a signed durable member link and owner deletion reaches that same member', async t => {
  const { api, mock, exchange } = await setup(t, { memberService: true });
  let status = 503;
  const proofs = [];
  mock.accountRequest = (path, raw, signature, reply) => {
    assert.equal(verifySignature(SECRET, raw, signature), true);
    const proof = JSON.parse(raw);
    assert.equal(path, '/api/opengym/' + proof.purpose);
    assert.equal(proof.issuer, mock.issuer);
    assert.equal(proof.audience, mock.clientId);
    proofs.push(proof);
    reply(status, { ok: status === 200 });
  };
  const unavailable = await exchange(makeDirectToken(mock));
  assert.equal(unavailable.status,503);
  assert.equal(unavailable.body.token,undefined);
  status = 200;
  const first = await exchange(makeDirectToken(mock));
  const repeat = await exchange(makeDirectToken(mock));
  assert.equal(first.status,200);
  assert.equal(repeat.body.user.id,first.body.user.id);
  assert.equal(proofs[0].opengymUid,first.body.user.id);
  assert.equal(proofs[0].subject,'user-ptd-1');
  const other = { sub: 'user-ptd-2', name:'Test Two', email:'two@example.test' };
  const second = await exchange(makeDirectToken(mock,other));
  assert.equal(second.status,200);
  assert.notEqual(second.body.user.id,first.body.user.id);
  assert.equal(proofs.at(-1).subject,other.sub);
  assert.equal(proofs.at(-1).opengymUid,second.body.user.id);
  const removeSecond = name => fetch(api + '/api/account/delete', {
    method:'POST', headers:{ Authorization:'Bearer ' + second.body.token, 'Content-Type':'application/json', Origin:'capacitor://localhost' },
    body: JSON.stringify({name}),
  });
  const count = proofs.length;
  assert.equal((await removeSecond('Wrong confirmation')).status,400);
  assert.equal(proofs.length,count);
  status = 409;
  assert.equal((await removeSecond('Test Two')).status,409);
  status = 200;
  assert.equal((await removeSecond('Test Two')).status,200);
  assert.equal(proofs.at(-1).purpose,'account-deletion');
  assert.equal(proofs.at(-1).subject,other.sub);
  const me = async token => (await fetch(api+'/api/me',{headers:{Authorization:'Bearer '+token}})).json();
  assert.equal((await me(first.body.token)).user.id,first.body.user.id);
  assert.equal((await me(second.body.token)).user ?? null,null);
});
