/* E7 & E12 tests: private runtime coaching voice rules loader (COACH_VOICE_RULES_FILE),
 * 2,000-char cap keeping all assembled prompts < 20,000 chars, browser-purity of api/coach/core/,
 * PTD AI Coach rebrand, and authenticated POST /api/coach/report validation & signed forwarding. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const { loadVoiceRules, _resetVoiceRulesCache, MAX_VOICE_RULES_CHARS } = await import('../coach/jobs.js');
const { buildPromptParts } = await import('../coach/core/prompt.js');
const { SYSTEM_PROMPT } = await import('../coach/core/system-prompt.js');
const { coachRoutes } = await import('../coach/routes.js');
const { verifySignature } = await import('../integrations/crypto.js');

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ptd-rules-'));

function captureLog() {
  const entries = [];
  const push = level => msg => {
    let parsed = null;
    try { parsed = JSON.parse(msg); } catch { /* plain text */ }
    entries.push({ level, msg, parsed });
  };
  return { entries, log: { info: push('info'), warn: push('warn'), error: push('error') } };
}

test('loadVoiceRules: unset env returns empty string with single startup notice', () => {
  _resetVoiceRulesCache();
  const { entries, log } = captureLog();
  assert.equal(loadVoiceRules({ env: {}, log }), '');
  assert.equal(loadVoiceRules({ env: {}, log }), '');
  const notices = entries.filter(e => e.parsed?.event === 'coach_rules_unset');
  assert.equal(notices.length, 1);
});

test('loadVoiceRules: missing, empty, and >2,000-char files fail open with structured warnings', () => {
  const dir = tmpDir();
  try {
    // Missing file (ENOENT)
    _resetVoiceRulesCache();
    let cap = captureLog();
    assert.equal(loadVoiceRules({ env: { COACH_VOICE_RULES_FILE: path.join(dir, 'nope.md') }, log: cap.log }), '');
    assert.equal(cap.entries[0].parsed.event, 'coach_rules_load_error');
    assert.equal(cap.entries[0].parsed.code, 'ENOENT');

    // Empty / 0-byte file
    _resetVoiceRulesCache();
    const emptyPath = path.join(dir, 'empty.md');
    fs.writeFileSync(emptyPath, '');
    cap = captureLog();
    assert.equal(loadVoiceRules({ env: { COACH_VOICE_RULES_FILE: emptyPath }, log: cap.log }), '');
    assert.equal(cap.entries[0].parsed.event, 'coach_rules_empty');

    // Oversized (> 2,000 chars) file
    _resetVoiceRulesCache();
    const bigPath = path.join(dir, 'big.md');
    fs.writeFileSync(bigPath, 'a'.repeat(MAX_VOICE_RULES_CHARS + 1));
    cap = captureLog();
    assert.equal(loadVoiceRules({ env: { COACH_VOICE_RULES_FILE: bigPath }, log: cap.log }), '');
    assert.equal(cap.entries[0].parsed.event, 'coach_rules_load_error');
    assert.equal(cap.entries[0].parsed.code, 'TOO_LARGE');
    assert.equal(cap.entries[0].parsed.chars, MAX_VOICE_RULES_CHARS + 1);
    assert.ok(!cap.entries[0].msg.includes('aaaaaaaaaa'), 'never logs raw prompt contents');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    _resetVoiceRulesCache();
  }
});

test('loadVoiceRules: valid <=2,000-char file loads with mtime cache, reloads on change, and stays <20,000 chars across all prompts', () => {
  const dir = tmpDir();
  try {
    _resetVoiceRulesCache();
    const rulesPath = path.join(dir, 'rules.md');
    const prefix = 'Speak directly, stay concise, keep cues practical. ';
    const ruleText = prefix + 'x'.repeat(MAX_VOICE_RULES_CHARS - prefix.length);
    assert.equal(ruleText.length, MAX_VOICE_RULES_CHARS);
    fs.writeFileSync(rulesPath, ruleText);

    const cap = captureLog();
    const first = loadVoiceRules({ env: { COACH_VOICE_RULES_FILE: rulesPath }, log: cap.log });
    assert.equal(first, ruleText);
    assert.equal(cap.entries.length, 1);
    assert.equal(cap.entries[0].parsed.event, 'coach_rules_loaded');
    assert.equal(cap.entries[0].parsed.chars, MAX_VOICE_RULES_CHARS);
    assert.match(cap.entries[0].parsed.sha256Prefix, /^[0-9a-f]{12}$/);

    // Second read hits mtime cache (no duplicate load log).
    const second = loadVoiceRules({ env: { COACH_VOICE_RULES_FILE: rulesPath }, log: cap.log });
    assert.equal(second, ruleText);
    assert.equal(cap.entries.length, 1);

    // Every assembled prompt (including review and refine) with max 2,000-char rules stays < 20,000 chars.
    for (const [kind, payload] of [
      ['create', {}],
      ['create', { refine: { previous: {}, text: 'swap leg press' } }],
      ['review', {}],
      ['debrief', {}],
      ['ask', {}],
      ['adapt', {}],
    ]) {
      const parts = buildPromptParts(kind, payload, null, first);
      assert.ok(parts.system.includes('Speak directly, stay concise'), `${parts.task} includes extraSystemRules`);
      assert.ok(parts.system.length < 20000, `${parts.task} length ${parts.system.length} must stay < 20000`);
    }

    // Modifying the file with a new mtime reloads automatically.
    const updated = 'Keep coaching notes focused and specific.';
    fs.writeFileSync(rulesPath, updated);
    const future = new Date(Date.now() + 5000);
    fs.utimesSync(rulesPath, future, future);
    const reloaded = loadVoiceRules({ env: { COACH_VOICE_RULES_FILE: rulesPath }, log: cap.log });
    assert.equal(reloaded, updated);
    assert.equal(cap.entries.length, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    _resetVoiceRulesCache();
  }
});

test('api/coach/core stays 100% browser-pure (no node:fs or process.env) and SYSTEM_PROMPT uses PTD AI Coach', () => {
  assert.match(SYSTEM_PROMPT, /PTD AI Coach/);
  assert.ok(!SYSTEM_PROMPT.includes('openGym Coach'));

  const coreDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'coach', 'core');
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []
  );
  for (const file of walk(coreDir)) {
    const src = fs.readFileSync(file, 'utf8');
    assert.ok(!/from\s+['"]node:fs['"]|require\(['"]node:fs['"]\)/.test(src), `${file} must not import node:fs`);
    assert.ok(!/\bprocess\.env\b/.test(src), `${file} must not read process.env`);
  }
});

test('POST /api/coach/report validates auth + reason, persists locally, and forwards signed to Zone B when PTD_BRAIN_URL is set', async () => {
  const dir = tmpDir();
  const forwarded = [];
  const secret = 'test_webhook_secret_1234567890abcdef';
  try {
    let authedUser = null;
    const callRoute = async (body, env = {}) => {
      let reply = null;
      const routes = coachRoutes({
        json: (_res, status, data) => { reply = { status, data }; },
        readBody: async () => body,
        readSession: () => authedUser,
        requireAdmin: () => false,
        dataDir: dir,
        env,
        fetchFn: async (url, init) => {
          forwarded.push({ url, ...init });
          return { ok: true, status: 200 };
        },
      });
      await routes['POST /api/coach/report']({}, {});
      return reply;
    };

    // Unauthenticated -> 401
    const unauth = await callRoute({ reason: 'unsafe' });
    assert.equal(unauth.status, 401);

    // Authenticated + invalid reason -> 400
    authedUser = { id: 'u_member_1' };
    const bad = await callRoute({ reason: 'not_valid' });
    assert.equal(bad.status, 400);

    // Valid without PTD_BRAIN_URL -> local persist, forwarded: false
    const localOnly = await callRoute({
      chatId: 'chat_1', messageId: 'msg_1', reason: 'wrong_exercise', note: 'Hurt shoulder', snippet: 'Do upright rows'
    }, {});
    assert.equal(localOnly.status, 200);
    assert.equal(localOnly.data.ok, true);
    assert.equal(localOnly.data.forwarded, false);
    const lines = fs.readFileSync(path.join(dir, 'coach', 'reports.jsonl'), 'utf8').trim().split('\n');
    assert.equal(lines.length, 1);
    assert.equal(JSON.parse(lines[0]).reason, 'wrong_exercise');

    // Valid with PTD_BRAIN_URL + GLOBAL_WEBHOOK_SECRET -> signed forward to /api/ai-reports
    const proxied = await callRoute({
      chatId: 'chat_1', messageId: 'msg_2', reason: 'unsafe', note: 'Bad load cue', snippet: 'Lift max weight injured'
    }, { PTD_BRAIN_URL: 'https://my.ptdcoach.ai/', GLOBAL_WEBHOOK_SECRET: secret });
    assert.equal(proxied.status, 200);
    assert.equal(proxied.data.ok, true);
    assert.equal(proxied.data.forwarded, true);
    assert.equal(forwarded.length, 1);
    assert.equal(forwarded[0].url, 'https://my.ptdcoach.ai/api/ai-reports');
    assert.equal(forwarded[0].headers['X-OpenGym-User'], 'u_member_1');
    assert.equal(verifySignature(secret, forwarded[0].body, forwarded[0].headers['X-OpenGym-Signature']), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
