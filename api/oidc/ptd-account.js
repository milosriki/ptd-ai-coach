import { signature } from '../integrations/crypto.js';

// Only PTD instances share an identity with the subscription and meal service.
export function ptdAccountService(env, fetchFn = fetch) {
  const base = (env.PTD_BRAIN_URL || (/^(1|true|yes|on)$/i.test(env.PTD_COACH_MODE || '') ? 'https://my.ptdcoach.ai' : '')).trim().replace(/\/+$/, '');
  if (!base) return null;
  return async (purpose, user, clientId) => {
    if (!user.oidc || user.oidc.iss !== base || !env.GLOBAL_WEBHOOK_SECRET) {
      throw new Error('PTD identity service configuration mismatch');
    }
    const body = JSON.stringify({ purpose, issuer: user.oidc.iss, audience: clientId,
      subject: user.oidc.sub, opengymUid: user.id });
    const path = purpose === 'native-link' ? '/api/opengym/native-link' : '/api/opengym/account-deletion';
    const response = await fetchFn(base + path, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json', 'X-OpenGym-Signature': signature(env.GLOBAL_WEBHOOK_SECRET, body) }, body,
    });
    if (response.status === 409) throw Object.assign(new Error('Member account requires support review'), { code: 'account-conflict' });
    if (!response.ok || (await response.json()).ok !== true) throw new Error('PTD account service did not confirm the request');
  };
}
