/* The member's own food log (GET /api/me/nutrition/day, POST|DELETE|PATCH /api/me/nutrition/log,
   POST /api/me/nutrition/targets): the real server.js in a child against a stand-in for the
   nutrition service. What it has to hold: only a session reaches it, the member is always the one
   in the session, a photo is read without being stored, what the service answers is cleaned, and
   the service's refusals keep their meaning. Plus the cleaning helpers on their own. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { boundPort } from './helpers.mjs';
import { MAX_IMAGE_CHARS, cleanAnalyzed, cleanBarcodeAnswer, cleanDayAnswer, cleanItem, cleanMeal, cleanMealAnswer, cleanMealLog, cleanMember, cleanProduct, cleanTargets, nullSource, openNutritionSource } from '../sources/nutrition.js';

const API = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = crypto.randomBytes(32).toString('hex');
const KEY = 'synthetic-nutrition-key';
const mint = uid => {
  const payload = `${uid}:${Date.now() + 86400000}:0`;
  return payload + '.' + crypto.createHmac('sha256', SECRET).update(payload).digest('base64url');
};
const today = () => new Date().toISOString().slice(0, 10);
const PHOTO = Buffer.from('a small picture of lunch').toString('base64');

/* The nutrition service as the server sees it: one food log per member, in memory. `seen` keeps
   every request it got, so a test can read what was (and was not) forwarded. */
async function service(t) {
  const logs = new Map(), seen = [];
  let next = { status: null, body: null };
  const srv = http.createServer((req, res) => {
    let raw = '';
    req.on('data', d => raw += d);
    req.on('end', () => {
      const url = new URL(req.url, 'http://x');
      const member = req.headers['x-member-id'];
      const body = raw ? JSON.parse(raw) : null;
      seen.push({ method: req.method, path: url.pathname, member, auth: req.headers.authorization, query: Object.fromEntries(url.searchParams), body });
      const send = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      if (req.headers.authorization !== 'Bearer ' + KEY) return send(401, { error: 'Unauthorized' });
      if (next.status) { const n = next; next = { status: null, body: null }; return send(n.status, n.body); }
      if (url.pathname === '/api/v1/integration/push/register') {
        if (member === 'u_new') return send(200, { ok: false, linked: false });
        if (req.method === 'POST') return send(200, { ok: true, linked: true });
        if (req.method === 'DELETE') return send(200, { ok: true, removed: 1 });
      }
      const meals = logs.get(member) || [];
      if (req.method === 'GET' && url.pathname === '/api/v1/integration/nutrition/day') {
        if (member === 'u_new') return send(200, { contract: 'ptd.nutrition.day.v1', linked: false });
        const live = meals.filter(m => !m.gone);
        return send(200, {
          contract: 'ptd.nutrition.day.v1', linked: true, date: url.searchParams.get('date'),
          targets: { kcal: 2200, protein_g: 170, carbs_g: 220, fat_g: 70, goal_type: 'fat_loss', internal: 'never shown' },
          totals: { kcal: live.reduce((a, m) => a + m.kcal, 0), protein_g: live.reduce((a, m) => a + m.protein_g, 0), carbs_g: 0, fat_g: 0, fibre_g: 0 },
          meals: live, week: [{ date: url.searchParams.get('date'), kcal: 400, protein: 30, logged: true }, { date: 'not a date' }],
          adaptive: { ready: false, estimatedTdee: 2550, recommendedKcal: 2200, recommendedProteinG: 170, trendWeightKg: null, note: 'Log three days to unlock.' },
          secret_field: 'never shown'
        });
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/integration/nutrition/log') {
        if (body.imageBase64 && body.save === false) {
          return send(200, { ok: true, saved: false, analyzed: { title: 'Chicken bowl', kcal: 520, protein_g: 48, carbs_g: 40, fat_g: 14, fibre_g: 6,
            items: [{ name: 'Grilled chicken', grams: 180, kcal: 280, protein_g: 52, carbs_g: 2, fat_g: 6 }, { grams: 5 }], coachTip: 'Good protein.', healthScore: 9, internal: 'no' } });
        }
        const meal = { id: 'm' + (meals.length + 1), title: body.title, meal_slot: body.meal_slot || 'meal', kcal: body.kcal || 0, protein_g: body.protein_g || 0,
          carbs_g: body.carbs_g || 0, fat_g: body.fat_g || 0, fibre_g: body.fibre_g || 0, source: body.source || 'manual', created_at: '2026-11-30T10:00:00Z', items: body.items };
        logs.set(member, [...meals, meal]);
        return send(200, { ok: true, saved: true, meal });
      }
      if (req.method === 'DELETE' && url.pathname === '/api/v1/integration/nutrition/log') {
        const m = meals.find(x => x.id === url.searchParams.get('id') && !x.gone);
        if (m) m.gone = true;
        return send(200, { ok: !!m, deleted: m ? 1 : 0 });
      }
      if (req.method === 'PATCH' && url.pathname === '/api/v1/integration/nutrition/log') {
        const m = meals.find(x => x.id === body.restoreId && x.gone);
        if (m) m.gone = false;
        return send(200, { ok: !!m, restored: m ? 1 : 0 });
      }
      if (req.method === 'POST' && url.pathname === '/api/v1/integration/nutrition/targets') return send(200, { ok: true });
      if (req.method === 'GET' && url.pathname === '/api/v1/integration/nutrition/barcode') {
        if (url.searchParams.get('code') !== '5449000000996') return send(404, { ok: false, found: false, error: 'Product not found' });
        return send(200, { ok: true, found: true, product: { barcode: '5449000000996', name: 'Cola Original', serving: '330 ml', serving_g: 330, basis: 'label_serving',
          kcal: 139, protein_g: 0, carbs_g: 35, fat_g: 0, fibre_g: 0, source: 'openfoodfacts', internal: 'never shown' }, secret_field: 'never shown' });
      }
      send(404, { error: 'not found' });
    });
  });
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => srv.close(resolve)));
  return { url: 'http://127.0.0.1:' + srv.address().port, seen, logs, answerNext: (status, body) => { next = { status, body }; } };
}

// The member's yes to AI photo reading, as the app stores it in their document (S.ptdPhotoConsent).
const writeState = (dataDir, uid, S) => fs.writeFileSync(path.join(dataDir, `state-${uid}.json`), JSON.stringify(S));
const ALLOWED = () => ({ ptdPhotoConsent: { at: Date.now(), v: 1 } });

// Ana and Ben said yes to AI photo reading; u_new never did.
async function start(t, env = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gym-food-'));
  fs.writeFileSync(path.join(dataDir, 'secret'), SECRET, { mode: 0o600 });
  const users = ['u_ana', 'u_ben', 'u_new'].map(id => ({ id, name: id.slice(2), created: new Date().toISOString() }));
  fs.writeFileSync(path.join(dataDir, 'db.json'), JSON.stringify({ users, creds: [], subs: [], invites: [] }));
  for (const uid of ['u_ana', 'u_ben']) writeState(dataDir, uid, ALLOWED());
  const child = spawn(process.execPath, ['server.js'], {
    cwd: API, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, PORT: '0', DATA_DIR: dataDir, ORIGIN: 'http://localhost:8080', RP_ID: 'localhost', NUTRITION_SOURCE: '', NUTRITION_URL: '', NUTRITION_SERVICE_TOKEN: '', ...env }
  });
  const h = { log: '', dataDir };
  child.stdout.on('data', d => h.log += d);
  child.stderr.on('data', d => h.log += d);
  t.after(() => { child.kill('SIGKILL'); fs.rmSync(dataDir, { recursive: true, force: true }); });
  const port = await boundPort(child, () => h.log);
  h.call = async (who, method, p, body) => {
    const r = await fetch(`http://127.0.0.1:${port}${p}`, {
      method, headers: { 'Content-Type': 'application/json', ...(who ? { Cookie: `gymsid=${mint(who)}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
    return { status: r.status, body: await r.json().catch(() => null), headers: r.headers };
  };
  return h;
}
const linked = svc => ({ NUTRITION_SOURCE: 'opennutrition', NUTRITION_URL: svc.url, NUTRITION_SERVICE_TOKEN: KEY });

test('every food route needs a session, and without a nutrition service answers 503', async t => {
  const h = await start(t);
  for (const [method, p, body] of [
    ['GET', '/api/me/nutrition/barcode?code=5449000000996'],
    ['GET', '/api/me/nutrition/day'], ['POST', '/api/me/nutrition/log', { title: 'Eggs' }],
    ['DELETE', '/api/me/nutrition/log?id=m1'], ['PATCH', '/api/me/nutrition/log', { restoreId: 'm1' }],
    ['POST', '/api/me/nutrition/targets', { kcal: 2200, protein_g: 170, carbs_g: 220, fat_g: 70 }]
  ]) {
    assert.equal((await h.call(null, method, p, body)).status, 401, method + ' ' + p);
    assert.equal((await h.call('u_ana', method, p, body)).status, 503, method + ' ' + p);
  }
});

test('a day: the member of the session, cleaned, never cached; a date outside two weeks is refused', async t => {
  const svc = await service(t);
  const h = await start(t, linked(svc));
  const r = await h.call('u_ana', 'GET', '/api/me/nutrition/day?date=' + today() + '&memberId=u_ben');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(r.body.memberId, 'u_ana');
  assert.equal(svc.seen.at(-1).member, 'u_ana');
  assert.equal(svc.seen.at(-1).auth, 'Bearer ' + KEY);
  assert.deepEqual(r.body.targets, { kcal: 2200, protein_g: 170, carbs_g: 220, fat_g: 70, goal_type: 'fat_loss' });
  assert.equal(r.body.secret_field, undefined);
  assert.equal(r.body.week.length, 1, 'a week entry without a date is dropped');
  assert.equal(r.body.adaptive.ready, false);
  // A member who never linked: said so, with nothing made up.
  const fresh = await h.call('u_new', 'GET', '/api/me/nutrition/day');
  assert.deepEqual({ linked: fresh.body.linked, meals: fresh.body.meals, targets: fresh.body.targets }, { linked: false, meals: [], targets: undefined });
  for (const bad of ['2000-01-01', '2026-02-31', 'today', '2999-01-01']) {
    assert.equal((await h.call('u_ana', 'GET', '/api/me/nutrition/day?date=' + bad)).status, 400, bad);
  }
});

test('a photo is read and not stored; the confirmed meal is stored; remove and undo', async t => {
  const svc = await service(t);
  const h = await start(t, linked(svc));
  const read = await h.call('u_ana', 'POST', '/api/me/nutrition/log', { imageBase64: PHOTO, mimeType: 'image/jpeg', hint: 'lunch', save: false, uid: 'u_ben' });
  assert.equal(read.status, 200);
  assert.deepEqual({ ok: read.body.ok, saved: read.body.saved }, { ok: true, saved: false });
  assert.equal(read.body.analyzed.title, 'Chicken bowl');
  assert.equal(read.body.analyzed.items.length, 1, 'a row without a name is dropped');
  assert.equal(read.body.analyzed.internal, undefined);
  assert.equal(read.body.analyzed.healthScore, 9);
  assert.equal(svc.seen.at(-1).body.uid, undefined, 'unknown fields are not forwarded');
  assert.equal(svc.seen.at(-1).body.save, false);
  assert.equal((svc.logs.get('u_ana') || []).length, 0);

  const items = [{ name: 'Grilled chicken', grams: 180, kcal: 280, protein_g: 52, carbs_g: 2, fat_g: 6 }, { name: 'Cooking olive oil', grams: 14, kcal: 119, protein_g: 0, carbs_g: 0, fat_g: 13.5 }];
  const saved = await h.call('u_ana', 'POST', '/api/me/nutrition/log', { title: 'Chicken bowl', kcal: 399, protein_g: 52, carbs_g: 2, fat_g: 19.5, source: 'photo_ai', meal_slot: 'lunch', items, logged_date: today() });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.saved, true);
  assert.equal(saved.body.meal.items.length, 2);
  assert.equal(svc.seen.at(-1).member, 'u_ana');
  const id = saved.body.meal.id;

  // Ben cannot remove Ana's meal: his request is for his own log, where there is no such meal.
  assert.equal((await h.call('u_ben', 'DELETE', '/api/me/nutrition/log?id=' + id)).status, 404);
  assert.equal((await h.call('u_ana', 'DELETE', '/api/me/nutrition/log?id=' + id)).status, 200);
  assert.equal((await h.call('u_ana', 'GET', '/api/me/nutrition/day')).body.meals.length, 0);
  assert.equal((await h.call('u_ana', 'PATCH', '/api/me/nutrition/log', { restoreId: id })).status, 200);
  assert.equal((await h.call('u_ana', 'GET', '/api/me/nutrition/day')).body.meals.length, 1);
  assert.equal((await h.call('u_ana', 'PATCH', '/api/me/nutrition/log', { restoreId: id })).status, 404, 'nothing left to bring back');
  assert.equal((await h.call('u_ana', 'DELETE', '/api/me/nutrition/log?id=../x')).status, 400);
  assert.equal((await h.call('u_ana', 'PATCH', '/api/me/nutrition/log', { restoreId: '' })).status, 400);
});

test('a photo or a correction is read only once the member allowed AI photo reading; words and barcodes need no yes', async t => {
  const svc = await service(t);
  const h = await start(t, linked(svc));
  const before = svc.seen.length;
  const refused = { error: 'Allow AI photo reading first.', code: 'photo-consent' };
  const photo = { imageBase64: PHOTO, mimeType: 'image/jpeg', save: false };
  const fix = { save: false, fixResults: { issue: 'grilled, not fried', imageBase64: PHOTO } };
  const fixNoPhoto = { save: false, fixResults: { issue: 'half', previousFoodData: { title: 'Bowl', kcal: 500 } } };
  for (const body of [photo, fix, fixNoPhoto, { ...photo, save: true, title: 'Lunch' }]) {
    const r = await h.call('u_new', 'POST', '/api/me/nutrition/log', body);
    assert.equal(r.status, 403, JSON.stringify(body).slice(0, 80));
    assert.deepEqual(r.body, refused);
    assert.equal(r.headers.get('cache-control'), 'private, no-store');
  }
  assert.equal(svc.seen.length, before, 'no picture leaves the server without the yes');

  // A meal by its name, and a barcode, are not read by AI: no yes is needed for them.
  assert.equal((await h.call('u_new', 'POST', '/api/me/nutrition/log', { title: 'Eggs', kcal: 150, logged_date: today() })).status, 200);
  assert.equal((await h.call('u_new', 'GET', '/api/me/nutrition/barcode?code=5449000000996')).status, 200);

  // A yes to an earlier version of the wording, or one with no time on it, is not a yes now.
  for (const consent of [{ at: Date.now(), v: 0 }, { at: Date.now(), v: '1' }, { v: 1 }, true, { at: 'yesterday', v: 1 }]) {
    writeState(h.dataDir, 'u_new', { ptdPhotoConsent: consent, pad: String(Math.random()) });
    assert.equal((await h.call('u_new', 'POST', '/api/me/nutrition/log', photo)).status, 403, JSON.stringify(consent));
  }
  assert.equal(svc.seen.length, before + 2);

  // Once the member's document carries the yes, the same photo is read.
  writeState(h.dataDir, 'u_new', ALLOWED());
  const read = await h.call('u_new', 'POST', '/api/me/nutrition/log', photo);
  assert.equal(read.status, 200);
  assert.equal(read.body.analyzed.title, 'Chicken bowl');
  assert.equal(svc.seen.at(-1).member, 'u_new');
  assert.equal((await h.call('u_new', 'POST', '/api/me/nutrition/log', fix)).status, 200);
});

test('what is not a meal is refused here and never forwarded', async t => {
  const svc = await service(t);
  const h = await start(t, linked(svc));
  const before = svc.seen.length;
  for (const body of [
    {}, { kcal: 300 }, { imageBase64: 'not base64 !!', save: false }, { imageBase64: '', save: false },
    { title: 'Eggs', logged_date: '30/11/2026' }, { title: 'Eggs', logged_date: '2000-01-01' }, { fixResults: { issue: '' } }, { fixResults: 'half' }
  ]) {
    assert.equal((await h.call('u_ana', 'POST', '/api/me/nutrition/log', body)).status, 400, JSON.stringify(body));
  }
  for (const body of [{}, { kcal: 100, protein_g: 170, carbs_g: 220, fat_g: 70 }, { kcal: 2200, protein_g: 170, carbs_g: 220 }, { kcal: '2200; drop', protein_g: 170, carbs_g: 220, fat_g: 70 }]) {
    assert.equal((await h.call('u_ana', 'POST', '/api/me/nutrition/targets', body)).status, 400, JSON.stringify(body));
  }
  assert.equal(svc.seen.length, before);
  const ok = await h.call('u_ana', 'POST', '/api/me/nutrition/targets', { kcal: 2320.4, protein_g: 170, carbs_g: 232, fat_g: 72, user_id: 'u_ben' });
  assert.equal(ok.status, 200);
  assert.deepEqual(svc.seen.at(-1).body, { kcal: 2320, protein_g: 170, carbs_g: 232, fat_g: 72 });
});

test('the service\'s refusals keep their meaning: a daily limit, no membership, a failed reading', async t => {
  const svc = await service(t);
  const h = await start(t, linked(svc));
  const photo = { imageBase64: PHOTO, save: false };
  svc.answerNext(429, { error: 'Daily limit reached' });
  const limit = await h.call('u_ana', 'POST', '/api/me/nutrition/log', photo);
  assert.deepEqual([limit.status, limit.body.code], [429, 'limit']);
  svc.answerNext(402, { error: 'subscription required' });
  const pay = await h.call('u_ana', 'POST', '/api/me/nutrition/log', photo);
  assert.deepEqual([pay.status, pay.body.code], [403, 'membership']);
  svc.answerNext(500, { ok: false, error: 'Meal photo analysis failed' });
  const failed = await h.call('u_ana', 'POST', '/api/me/nutrition/log', photo);
  assert.deepEqual([failed.status, failed.body.code], [502, 'upstream']);
  svc.answerNext(200, { ok: true, saved: false, analyzed: null });
  assert.equal((await h.call('u_ana', 'POST', '/api/me/nutrition/log', photo)).status, 502, 'an answer with no reading in it is not passed on as one');
  svc.answerNext(500, { error: 'down' });
  assert.equal((await h.call('u_ana', 'GET', '/api/me/nutrition/day')).status, 503);
});

test('cleanMealLog: a photo, a stored meal, a correction', () => {
  assert.deepEqual(cleanMealLog({ imageBase64: PHOTO, save: false, mimeType: 'image/heic' }).body, { save: false, imageBase64: PHOTO, mimeType: 'image/jpeg' });
  assert.equal(cleanMealLog({ title: 'Eggs' }).body.save, true);
  assert.equal(cleanMealLog({ imageBase64: 'A'.repeat(MAX_IMAGE_CHARS + 4) }).error, 'invalid image');
  assert.ok(cleanMealLog({ imageBase64: 'A'.repeat(MAX_IMAGE_CHARS) }).body);
  assert.equal(cleanMealLog({ imageBase64: 'data:image/jpeg;base64,' + PHOTO }).error, 'invalid image');
  const m = cleanMealLog({ title: ' Bowl '.repeat(40), meal_slot: 'brunch', source: 'hack', kcal: -5, protein_g: '52', fat_g: 1e9, ethanol_g: 15, barcode: '5449000000996', items: [{ name: 'Rice', grams: 150, kcal: 195 }, null, { name: '' }] }).body;
  assert.equal(m.title.length, 140);
  assert.deepEqual([m.meal_slot, m.source, m.kcal, m.fat_g], [undefined, undefined, undefined, undefined]);
  assert.deepEqual([m.protein_g, m.ethanol_g, m.barcode], [52, 15, '5449000000996']);
  assert.deepEqual(m.items, [{ name: 'Rice', grams: 150, kcal: 195 }]);
  const fix = cleanMealLog({ fixResults: { issue: 'grilled, not fried', previousFoodData: { title: 'Bowl', kcal: 500, items: [{ name: 'Chicken', kcal: 300 }], extra: 1 }, imageBase64: PHOTO }, save: false }).body;
  assert.equal(fix.fixResults.issue, 'grilled, not fried');
  assert.equal(fix.fixResults.previousFoodData.extra, undefined);
  assert.equal(fix.fixResults.previousFoodData.items[0].name, 'Chicken');
  assert.equal(fix.fixResults.imageBase64, PHOTO);
  assert.equal(cleanMealLog(null).error, 'invalid meal');
});

test('cleanMealLog: what the member said about their food goes on with a reading only', () => {
  const member = { diet: ' vegetarian ', allergies: ['nuts', 7, '', 'x'.repeat(60)], likes: Array.from({ length: 30 }, (_, i) => 'food' + i), extra: 'dropped' };
  const read = cleanMealLog({ imageBase64: PHOTO, save: false, member }).body;
  assert.equal(read.member.diet, 'vegetarian');
  assert.deepEqual(read.member.allergies, ['nuts', 'x'.repeat(40)]);
  assert.equal(read.member.likes.length, 24);
  assert.equal(read.member.extra, undefined);
  const fix = cleanMealLog({ save: false, fixResults: { issue: 'half', imageBase64: PHOTO }, member: { likes: ['rice'] } }).body;
  assert.deepEqual(fix.member, { likes: ['rice'] });
  assert.equal(cleanMealLog({ title: 'Eggs', member }).body.member, undefined);
  for (const junk of [null, 'vegan', ['nuts'], {}, { diet: 5, allergies: 'nuts', likes: [null] }]) assert.equal(cleanMealLog({ imageBase64: PHOTO, member: junk }).body.member, undefined);
  assert.equal(cleanMember({ diet: '' }), null);
});

test('cleanTargets, cleanItem, cleanMeal, cleanAnalyzed, cleanMealAnswer, cleanDayAnswer', () => {
  assert.deepEqual(cleanTargets({ kcal: 2200.6, protein_g: 170, carbs_g: 0, fat_g: 70 }), { kcal: 2201, protein_g: 170, carbs_g: 0, fat_g: 70 });
  assert.equal(cleanTargets({ kcal: 2200, protein_g: 5, carbs_g: 200, fat_g: 70 }), null);
  assert.equal(cleanTargets(undefined), null);
  assert.equal(cleanItem({ grams: 10 }), null);
  assert.deepEqual(cleanItem({ name: 'Oil', unit: 'tbsp', qty: 1, kcal: 119, fat_g: 13.5, junk: true }), { name: 'Oil', kcal: 119, fat_g: 13.5, qty: 1, unit: 'tbsp' });
  assert.equal(cleanMeal({ title: 'No id' }), null);
  assert.equal(cleanMeal({ id: 7, title: 'Eggs', kcal: 144 }).id, '7');
  assert.equal(cleanAnalyzed({ title: 'x', healthScore: 14 }).healthScore, 10);
  assert.equal(cleanAnalyzed({ title: 'x' }).healthScore, undefined);
  assert.equal(cleanAnalyzed({ title: 'x', shouldUseLabelScanner: true }).shouldUseLabelScanner, true);
  assert.deepEqual(cleanMealAnswer({ ok: false, error: 'no' }), { ok: false, error: 'no' });
  assert.deepEqual(cleanMealAnswer(null), { ok: false });
  assert.deepEqual(cleanMealAnswer({ ok: true, saved: true, meal: {} }), { ok: false });
  assert.equal(cleanDayAnswer({ linked: true }, '2026-11-30'), null);
  assert.deepEqual(cleanDayAnswer({ linked: false }, '2026-11-30'), { linked: false, date: '2026-11-30', meals: [], week: [] });
});

test('the source: nothing without a link, null when the service cannot be reached', async () => {
  assert.equal(await nullSource.getDay('u1', { date: '2026-11-30' }), null);
  assert.equal(await nullSource.logMeal('u1', { title: 'Eggs' }), null);
  const calls = [];
  const down = openNutritionSource({ url: 'http://nutrition.test/', tokenFor: () => 't', fetchImpl: async (...a) => { calls.push(a); throw new Error('down'); } });
  assert.equal(await down.getDay('u1', { date: '2026-11-30' }), null);
  assert.equal(await down.logMeal('u1', { title: 'Eggs' }), null);
  assert.equal(calls[0][0], 'http://nutrition.test/api/v1/integration/nutrition/day?date=2026-11-30');
  assert.equal(calls[1][1].headers['X-Member-Id'], 'u1');
  const unlinked = openNutritionSource({ url: 'http://nutrition.test', tokenFor: () => null, fetchImpl: async () => { throw new Error('must not be called'); } });
  assert.equal(await unlinked.setTargets('u1', { kcal: 2000 }), null);
});

test('a row the nutrition service stored (base figures and a portion) is read as what it adds to the meal', () => {
  // ptd-coach-brain src/lib/meal-studio.ts IngredientRow, as day.meals[].items and meal.items carry it
  assert.deepEqual(
    cleanItem({ id: 'r1', name: 'Rice', unit: 'g', qty: 150, baseQty: 100, baseKcal: 130, baseProtein: 2.7, baseCarbs: 28, baseFat: 0.3, baseFibre: 0, baseSugar: 0, baseSodiumMg: 0, baseEthanolG: 0 }),
    { name: 'Rice', grams: 150, kcal: 195, protein_g: 4.1, carbs_g: 42, fat_g: 0.5 });
  assert.deepEqual(
    cleanItem({ name: 'Cooking olive oil', unit: 'tbsp', qty: 2, baseQty: 1, baseKcal: 119, baseProtein: 0, baseCarbs: 0, baseFat: 13.5 }),
    { name: 'Cooking olive oil', qty: 2, unit: 'tbsp', kcal: 238, protein_g: 0, carbs_g: 0, fat_g: 27 });
  // no portion given: the base amount is on the plate
  assert.deepEqual(cleanItem({ name: 'Egg', unit: 'piece', baseQty: 2, baseKcal: 144, baseProtein: 12.6, baseCarbs: 0.8, baseFat: 9.6, baseSodiumMg: 140 }),
    { name: 'Egg', qty: 2, unit: 'piece', kcal: 144, protein_g: 12.6, carbs_g: 0.8, fat_g: 9.6, sodium_mg: 140 });
});

test('a barcode: looked up for the member of the session, cleaned; not found and unavailable keep their meaning', async t => {
  const svc = await service(t);
  const h = await start(t, linked(svc));
  const r = await h.call('u_ana', 'GET', '/api/me/nutrition/barcode?code=5449000000996&memberId=u_ben');
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  assert.equal(svc.seen.at(-1).member, 'u_ana');
  assert.equal(svc.seen.at(-1).path, '/api/v1/integration/nutrition/barcode');
  assert.deepEqual(svc.seen.at(-1).query, { code: '5449000000996' });
  assert.deepEqual(r.body, { ok: true, found: true, product: { barcode: '5449000000996', name: 'Cola Original', serving: '330 ml', serving_g: 330,
    kcal: 139, protein_g: 0, carbs_g: 35, fat_g: 0, fibre_g: 0, source: 'openfoodfacts' } });
  const missing = await h.call('u_ana', 'GET', '/api/me/nutrition/barcode?code=12345678');
  assert.deepEqual([missing.status, missing.body.code], [404, 'not-found']);
  svc.answerNext(503, { ok: false, found: false, error: 'Barcode lookup is unavailable' });
  const down = await h.call('u_ana', 'GET', '/api/me/nutrition/barcode?code=12345678');
  assert.deepEqual([down.status, down.body.code], [502, 'upstream']);
});

test('a barcode that is not 8 to 14 digits is refused here and never forwarded', async t => {
  const svc = await service(t);
  const h = await start(t, linked(svc));
  const before = svc.seen.length;
  for (const bad of ['', '1234567', '123456789012345', '5449000000996x', '5449%20000', 'abcdefgh', '../../day', '-12345678', '1234567.8']) {
    const r = await h.call('u_ana', 'GET', '/api/me/nutrition/barcode?code=' + bad);
    assert.deepEqual([r.status, r.body.code], [400, 'invalid'], bad);
  }
  assert.equal((await h.call('u_ana', 'GET', '/api/me/nutrition/barcode')).status, 400);
  assert.equal(svc.seen.length, before);
});

test('the nutrition service\'s own error text never reaches the browser; it is logged here', async t => {
  const svc = await service(t);
  const h = await start(t, linked(svc));
  const detail = 'Meal photo analysis failed (500): upstream said internal-detail-7731';
  svc.answerNext(500, { ok: false, error: detail });
  const failed = await h.call('u_ana', 'POST', '/api/me/nutrition/log', { imageBase64: PHOTO, save: false });
  assert.deepEqual([failed.status, failed.body.code], [502, 'upstream']);
  assert.equal(failed.body.error, 'Nutrition could not complete the request');
  svc.answerNext(400, { ok: false, error: 'Without the photo we can only halve internal-detail-4410' });
  const refused = await h.call('u_ana', 'POST', '/api/me/nutrition/log', { title: 'Eggs' });
  assert.deepEqual([refused.status, refused.body.code], [400, 'invalid']);
  assert.equal(refused.body.error, 'Nutrition could not use that request');
  for (const r of [failed, refused]) assert.doesNotMatch(JSON.stringify(r.body), /internal-detail/);
  // the detail stays on the server, for whoever reads its log
  for (let i = 0; i < 50 && !/internal-detail-4410/.test(h.log); i++) await new Promise(r => setTimeout(r, 10));
  assert.match(h.log, /internal-detail-7731/);
  assert.match(h.log, /internal-detail-4410/);
});

test('cleanProduct and cleanBarcodeAnswer: a product with a name and numbers, nothing else', () => {
  const p = cleanProduct({ barcode: '5449000000996', name: ' Cola '.repeat(40), serving: '330 ml', serving_g: 330, kcal: 139, protein_g: '0', carbs_g: 35, fat_g: -1, fibre_g: 1e9, source: 'x', extra: 1 });
  assert.equal(p.name.length, 140);
  assert.deepEqual([p.kcal, p.protein_g, p.carbs_g, p.fat_g, p.fibre_g, p.serving_g, p.source, p.extra], [139, 0, 35, 0, 0, 330, 'openfoodfacts', undefined]);
  assert.equal(cleanProduct({ barcode: '5449000000996', kcal: 10 }), null, 'no name');
  assert.equal(cleanProduct({ name: 'Cola', barcode: '5449000000996' }), null, 'no energy');
  assert.equal(cleanProduct({ name: 'Cola', barcode: 'abc', kcal: 10 }).barcode, undefined);
  assert.equal(cleanProduct({ name: 'Cola', kcal: 10, serving_g: 'x' }).serving_g, null);
  assert.deepEqual(cleanBarcodeAnswer({ ok: true, found: true, product: { name: 'Cola', kcal: 139 } }).product.name, 'Cola');
  assert.deepEqual(cleanBarcodeAnswer({ ok: true, found: true, product: null }), { ok: false });
  assert.deepEqual(cleanBarcodeAnswer({ ok: false, found: false, error: 'secret' }), { ok: false });
  assert.deepEqual(cleanBarcodeAnswer(null), { ok: false });
});

test('the source: a barcode is asked for the member, and nothing without a link', async () => {
  assert.equal(await nullSource.lookupBarcode('u1', '12345678'), null);
  const calls = [];
  const down = openNutritionSource({ url: 'http://nutrition.test/', tokenFor: () => 't', fetchImpl: async (...a) => { calls.push(a); throw new Error('down'); } });
  assert.equal(await down.lookupBarcode('u1', '12345678'), null);
  assert.equal(calls[0][0], 'http://nutrition.test/api/v1/integration/nutrition/barcode?code=12345678');
  assert.equal(calls[0][1].headers['X-Member-Id'], 'u1');
});

/* The push token relay (POST|DELETE /api/me/push-token): for a member's phone that holds no Zone B
   session. The member is the session's, the token is checked, Zone B's answer keeps its meaning,
   and the server's log line never carries the token. */
const PUSH_TOKEN = 'a1b2c3d4'.repeat(8);

test('push token relay: a session is needed, a bad token never leaves, without a service it is 503', async t => {
  const h = await start(t);
  assert.equal((await h.call(null, 'POST', '/api/me/push-token', { token: PUSH_TOKEN, platform: 'ios' })).status, 401);
  assert.equal((await h.call(null, 'DELETE', '/api/me/push-token', { token: PUSH_TOKEN })).status, 401);
  for (const body of [{ token: 'short', platform: 'ios' }, { token: PUSH_TOKEN, platform: 'web' }, { token: PUSH_TOKEN + ' <x>', platform: 'ios' }, {}]) {
    assert.equal((await h.call('u_ana', 'POST', '/api/me/push-token', body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await h.call('u_ana', 'POST', '/api/me/push-token', { token: PUSH_TOKEN, platform: 'ios' })).status, 503);
});

test('push token relay: forwarded for the session member only, linked and unlinked answered, no token in the log', async t => {
  const svc = await service(t);
  const h = await start(t, linked(svc));
  const r = await h.call('u_ana', 'POST', '/api/me/push-token', { token: PUSH_TOKEN, platform: 'ios', member: 'u_ben' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { ok: true, linked: true });
  assert.equal(r.headers.get('cache-control'), 'private, no-store');
  const sent = svc.seen.filter(x => x.path === '/api/v1/integration/push/register');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].member, 'u_ana');
  assert.equal(sent[0].auth, 'Bearer ' + KEY);
  assert.deepEqual(sent[0].body, { token: PUSH_TOKEN, platform: 'ios' });
  // Not linked over there: a 200 that says so, never ok, so the phone keeps trying.
  assert.deepEqual((await h.call('u_new', 'POST', '/api/me/push-token', { token: PUSH_TOKEN, platform: 'android' })).body, { ok: false, linked: false });
  const del = await h.call('u_ana', 'DELETE', '/api/me/push-token', { token: PUSH_TOKEN });
  assert.equal(del.status, 200);
  assert.deepEqual(del.body, { ok: true });
  assert.equal(svc.seen.filter(x => x.path === '/api/v1/integration/push/register' && x.method === 'DELETE')[0].member, 'u_ana');
  assert.match(h.log, /"evt":"push_token_relay"/);
  assert.ok(!h.log.includes(PUSH_TOKEN), 'the token is never logged');
});

test('push token relay: a refusal over there is a 502, not a silent success', async t => {
  const svc = await service(t);
  const h = await start(t, linked(svc));
  svc.answerNext(401, { error: 'Unauthorized' });
  const r = await h.call('u_ana', 'POST', '/api/me/push-token', { token: PUSH_TOKEN, platform: 'ios' });
  assert.equal(r.status, 502);
  assert.equal(r.body.code, 'refused');
});
