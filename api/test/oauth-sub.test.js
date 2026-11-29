/* P0-2 regression test: OAuth 2.1 token exchange and refresh must include `sub` (Zone A userId)
 * so Zone B /api/opengym/oauth/callback binds opengym_links.opengym_uid cleanly without /api/me. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { approve, exchange, refresh } from '../oauth.js';

function pkceChallenge(verifier) {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

test('oauth approve -> exchange and refresh include verified sub (userId)', () => {
  const pending = new Map();
  const codes = new Map();
  const verifier = 'a'.repeat(48);
  const challenge = pkceChallenge(verifier);
  const db = {
    oauthClients: [{ id: 'cli_1', name: 'Zone B', redirects: ['https://my.ptdcoach.ai/api/opengym/oauth/callback'] }],
    apiTokens: [],
  };

  pending.set('req_1', {
    clientId: 'cli_1',
    clientName: 'Zone B',
    assistant: null,
    redirect: 'https://my.ptdcoach.ai/api/opengym/oauth/callback',
    state: 'st_1',
    issuer: 'https://ptdcoach.ai',
    challenge,
    scopes: ['read'],
    days: 30,
    refresh: true,
    at: Date.now(),
  });

  const approved = approve(pending, codes, 'req_1', { scopes: ['read'], days: 30 }, (_name, scopes, _days, connector) => {
    const row = {
      id: 'tok_1',
      userId: 'og_user_42',
      scopes,
      sv: 1,
      exp: Date.now() + 86400_000 * 30,
      connector,
    };
    db.apiTokens.push(row);
    return { value: 'ogt_access_initial', scopes, expiresIn: 3600, row };
  });
  assert.equal(approved.ok, true);

  const code = new URL(approved.redirect).searchParams.get('code');
  assert.ok(code);

  const form = new Map([
    ['grant_type', 'authorization_code'],
    ['code', code],
    ['client_id', 'cli_1'],
    ['redirect_uri', 'https://my.ptdcoach.ai/api/opengym/oauth/callback'],
    ['code_verifier', verifier],
  ]);
  const ex = exchange(codes, form, db);
  assert.equal(ex.status, 200);
  assert.equal(ex.body.sub, 'og_user_42');
  assert.ok(ex.body.refresh_token);

  const refForm = new Map([
    ['grant_type', 'refresh_token'],
    ['refresh_token', ex.body.refresh_token],
    ['client_id', 'cli_1'],
  ]);
  const ref = refresh(db, refForm, (uid) => (uid === 'og_user_42' ? { id: uid, disabled: false, sv: 1 } : null));
  assert.equal(ref.status, 200);
  assert.equal(ref.body.sub, 'og_user_42');
});
