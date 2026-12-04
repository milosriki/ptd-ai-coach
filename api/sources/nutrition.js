/* The nutrition hook (docs/TRAINERS.md, "Nutrition"): where a trainer's "nutrition" category gets
 * its numbers from. An interface with one built-in source that knows nothing, so the category is
 * wired through consent, permissions and the dashboard today, and openNutrition (or Apple Health,
 * Health Connect) can plug in later without touching any of that.
 *
 *   source.status(memberId)                  -> 'not-linked' | 'ok' | 'error'
 *   source.getSummary(memberId, { from, to }) -> null | {
 *     source: 'opennutrition', days: [{ date, kcal, protein, carbs, fat, fibre?, target?: { kcal, protein }, logged }],
 *     checkin?: { trend, expenditure, note } }
 *
 * The member's own food log (the Food screen, GET /api/me/nutrition/day and POST /api/me/nutrition/log)
 * goes through the same source, always for the signed-in member and nobody else:
 *
 *   source.getDay(memberId, { date })        -> null | { linked, date, targets, totals, meals, week, adaptive, ... }
 *   source.logMeal(memberId, body)           -> null | { status, body }   a preview (save: false) or a saved meal
 *   source.deleteMeal(memberId, id)          -> null | { status, body }
 *   source.restoreMeal(memberId, id)         -> null | { status, body }
 *   source.setTargets(memberId, targets)     -> null | { status, body }
 *   source.lookupBarcode(memberId, code)     -> null | { status, body }   one packaged product, read only
 *
 * null means the source could not be reached (or there is none); a status is the outside app's own
 * answer, cleaned (cleanDayAnswer, cleanMealAnswer), so nothing it sends is passed on unread.
 *
 * The member's token for the outside app never reaches a trainer: the server asks on the member's
 * behalf, only when a trainer with nutrition at "See" opens the member, and caches the answer.
 * openNutrition already speaks scoped tokens (`summary:read`, `coach:read`); this side asks for
 * `summary:read` and nothing else. */

/** The default: nobody is linked, every summary is empty. */
export const nullSource = Object.freeze({
  id: 'none',
  status: () => 'not-linked',
  getSummary: async () => null,
  // The member's own food log (GET /api/me/nutrition/day and friends): nothing to read or write.
  getDay: async () => null,
  logMeal: async () => null,
  deleteMeal: async () => null,
  restoreMeal: async () => null,
  setTargets: async () => null,
  lookupBarcode: async () => null,
  // The member's phone push token, relayed for a phone that holds no Zone B session of its own.
  registerPush: async () => null,
  deregisterPush: async () => null,
});

const DAY = 86400000;
const iso = t => new Date(t).toISOString().slice(0, 10);
// A missing value stays missing: +null is 0, which read an unlogged macro as zero.
const num = v => (v === null || v === undefined || v === '' ? null : Number.isFinite(+v) ? Math.round(+v * 10) / 10 : null);

/** One day of whatever an outside app answered, in the shape above (unknown fields dropped).
 *  openNutrition's own contract (opennutrition.summary.v1, its docs/integration-opengym.md) names
 *  them energy / carbohydrate / targets.energy; both spellings are read, so a linked member's days
 *  are not all nulls (before 1.4.5 only kcal / carbs / target were looked at). */
export function cleanDay(d) {
  if (!d || typeof d !== 'object' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) return null;
  const src = d.target && typeof d.target === 'object' ? d.target : d.targets && typeof d.targets === 'object' ? d.targets : null;
  const t = src ? { kcal: num(src.kcal ?? src.energy), protein: num(src.protein) } : null;
  return { date: d.date, kcal: num(d.kcal ?? d.energy), protein: num(d.protein), carbs: num(d.carbs ?? d.carbohydrate), fat: num(d.fat),
    ...(d.fibre != null ? { fibre: num(d.fibre) } : {}), ...(t ? { target: t } : {}), logged: d.logged !== false,
    ...(Number.isInteger(d.proteinMeals) && d.proteinMeals >= 0 && d.proteinMeals <= 12 ? { proteinMeals: d.proteinMeals } : {}) };
}

// ---- the member's own food log: what goes out, and what comes back, cleaned ----

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const SLOTS = new Set(['breakfast', 'lunch', 'dinner', 'snack', 'meal']);
const SOURCES = new Set(['manual', 'photo_ai', 'barcode', 'label', 'voice', 'recipe', 'staple', 'search']);
const MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
// A 1080 px JPEG at quality 0.8 is 100 to 400 KB, a third more as base64. Three million characters
// leaves room for a busy plate and stays well under the server's 5 MB body.
export const MAX_IMAGE_CHARS = 3_000_000;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
// A macro or an energy figure: a finite number from 0 up to `max`, one decimal; anything else is missing.
const amount = (v, max = 20000) => { const n = num(v); return n === null || n < 0 || n > max ? null : n; };

/** One ingredient row of a meal: a name and its numbers. null when it has no name. */
export function cleanItem(it) {
  if (!it || typeof it !== 'object') return null;
  const name = str(it.name, 80);
  if (!name) return null;
  const out = { name };
  // The nutrition service stores a row as "baseQty of unit is these numbers, qty is on the plate"
  // (baseKcal, baseProtein, ...). The app reads a row as what it adds to the meal, so such a row
  // is brought to that here: each figure at qty / baseQty, grams when the unit is grams.
  if (it.baseQty !== undefined || it.baseKcal !== undefined) {
    const base = amount(it.baseQty, 5000) || 1;
    const qty = amount(it.qty, 250000);
    const on = qty === null ? base : qty;
    const k = on / base;
    const unit = str(it.unit, 16) || 'serving';
    if (unit === 'g') out.grams = Math.round(on * 10) / 10; else { out.qty = Math.round(on * 100) / 100; out.unit = unit; }
    for (const [to, from, max] of [['kcal', 'baseKcal'], ['protein_g', 'baseProtein'], ['carbs_g', 'baseCarbs'], ['fat_g', 'baseFat'],
      ['fibre_g', 'baseFibre'], ['sugar_g', 'baseSugar'], ['sodium_mg', 'baseSodiumMg'], ['ethanol_g', 'baseEthanolG']]) {
      const v = amount(it[from], max);
      if (v !== null && (v > 0 || to === 'kcal' || to === 'protein_g' || to === 'carbs_g' || to === 'fat_g')) out[to] = Math.round(v * k * 10) / 10;
    }
    return out;
  }
  for (const k of ['grams', 'kcal', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g', 'sugar_g', 'sodium_mg', 'ethanol_g', 'qty']) {
    const v = amount(it[k]);
    if (v !== null) out[k] = v;
  }
  const unit = str(it.unit, 16);
  if (unit) out.unit = unit;
  return out;
}

const cleanItems = v => (Array.isArray(v) ? v.slice(0, 40).map(cleanItem).filter(Boolean) : null);
const cleanImage = v => (typeof v === 'string' && v.length > 0 && v.length <= MAX_IMAGE_CHARS && BASE64.test(v) ? v : null);

/**
 * What the member told the app about their food (diet, allergies, liked foods), so the tip that
 * comes back with a photo reading can fit them. Short plain strings only; null when nothing is left.
 */
export function cleanMember(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const list = (a, max) => (Array.isArray(a) ? a.map(x => str(x, 40)).filter(Boolean).slice(0, max) : []);
  const out = {};
  const diet = str(v.diet, 40); if (diet) out.diet = diet;
  const allergies = list(v.allergies, 12); if (allergies.length) out.allergies = allergies;
  const likes = list(v.likes, 24); if (likes.length) out.likes = likes;
  return Object.keys(out).length ? out : null;
}

/**
 * A meal the app wants read (a photo, `save: false`) or stored, as the outside app is asked for it.
 * Answers { body } or { error }: an image that is not base64 or is too large, a date that is not a
 * date, are refused here rather than forwarded. Unknown fields are dropped.
 */
export function cleanMealLog(body) {
  if (!body || typeof body !== 'object') return { error: 'invalid meal' };
  const out = { save: body.save !== false };
  if (body.imageBase64 !== undefined) {
    const img = cleanImage(body.imageBase64);
    if (!img) return { error: 'invalid image' };
    out.imageBase64 = img;
    out.mimeType = MIMES.has(body.mimeType) ? body.mimeType : 'image/jpeg';
  }
  if (body.logged_date !== undefined) {
    if (typeof body.logged_date !== 'string' || !DATE.test(body.logged_date)) return { error: 'invalid date' };
    out.logged_date = body.logged_date;
  }
  const hint = str(body.hint, 500); if (hint) out.hint = hint;
  const title = str(body.title, 140); if (title) out.title = title;
  if (SLOTS.has(body.meal_slot)) out.meal_slot = body.meal_slot;
  if (SOURCES.has(body.source)) out.source = body.source;
  const barcode = str(body.barcode, 32); if (/^[0-9A-Za-z-]{4,32}$/.test(barcode)) out.barcode = barcode;
  const notes = str(body.notes, 500); if (notes) out.notes = notes;
  for (const k of ['kcal', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g', 'ethanol_g']) {
    const v = amount(body[k]);
    if (v !== null) out[k] = v;
  }
  const items = cleanItems(body.items);
  if (items && items.length) out.items = items;
  if (body.fixResults !== undefined) {
    const f = body.fixResults;
    if (!f || typeof f !== 'object') return { error: 'invalid correction' };
    const issue = str(f.issue, 500);
    if (!issue) return { error: 'invalid correction' };
    const prev = f.previousFoodData && typeof f.previousFoodData === 'object' ? cleanAnalyzed(f.previousFoodData) : null;
    const fix = { issue, ...(prev ? { previousFoodData: prev } : {}) };
    if (f.imageBase64 !== undefined) {
      const img = cleanImage(f.imageBase64);
      if (!img) return { error: 'invalid image' };
      fix.imageBase64 = img;
    }
    out.fixResults = fix;
  }
  if (!out.imageBase64 && !out.title && !out.fixResults) return { error: 'a title or a photo is required' };
  // Only a reading uses it: what the member said about their food goes on with the photo.
  if (out.imageBase64 || out.fixResults) { const member = cleanMember(body.member); if (member) out.member = member; }
  return { body: out };
}

/** Daily targets the member sets: each inside what a person can eat, or the request is refused. */
export function cleanTargets(body) {
  if (!body || typeof body !== 'object') return null;
  const lim = { kcal: [800, 6000], protein_g: [20, 400], carbs_g: [0, 900], fat_g: [10, 300] };
  const out = {};
  for (const [k, [lo, hi]] of Object.entries(lim)) {
    const v = num(body[k]);
    if (v === null || v < lo || v > hi) return null;
    out[k] = Math.round(v);
  }
  return out;
}

const macros = m => ({ kcal: num(m?.kcal), protein_g: num(m?.protein_g), carbs_g: num(m?.carbs_g), fat_g: num(m?.fat_g), fibre_g: num(m?.fibre_g) });

/** What a photo was read as: a title, totals and ingredient rows. Used both ways (a correction sends it back). */
export function cleanAnalyzed(a) {
  if (!a || typeof a !== 'object') return null;
  const health = a.healthScore;
  return {
    title: str(a.title, 140), ...macros(a),
    ...(num(a.ethanol_g) ? { ethanol_g: num(a.ethanol_g) } : {}),
    items: cleanItems(a.items) || [],
    ...(str(a.coachTip, 500) ? { coachTip: str(a.coachTip, 500) } : {}),
    ...(Number.isFinite(+health) && health !== null && health !== '' ? { healthScore: Math.min(10, Math.max(0, Math.round(+health))) } : {}),
    ...(a.shouldUseLabelScanner === true ? { shouldUseLabelScanner: true } : {})
  };
}

/** One stored meal as the app lists it. null without an id. */
export function cleanMeal(m) {
  if (!m || typeof m !== 'object') return null;
  const id = str(String(m.id ?? ''), 64);
  if (!id) return null;
  const items = cleanItems(m.items);
  return {
    id, title: str(m.title, 140), meal_slot: SLOTS.has(m.meal_slot) ? m.meal_slot : 'meal', ...macros(m),
    source: str(m.source, 24) || 'manual',
    ...(str(m.created_at, 40) ? { created_at: str(m.created_at, 40) } : {}),
    ...(typeof m.logged_date === 'string' && DATE.test(m.logged_date) ? { logged_date: m.logged_date } : {}),
    ...(str(m.coachTip, 500) ? { coachTip: str(m.coachTip, 500) } : {}),
    ...(items && items.length ? { items } : {})
  };
}

/** The answer to a meal that was read or stored. */
export function cleanMealAnswer(b) {
  if (!b || typeof b !== 'object') return { ok: false };
  if (b.ok === false) return { ok: false, ...(str(b.error, 200) ? { error: str(b.error, 200) } : {}) };
  if (b.saved === false) { const analyzed = cleanAnalyzed(b.analyzed); return analyzed ? { ok: true, saved: false, analyzed } : { ok: false }; }
  const meal = cleanMeal(b.meal);
  return meal ? { ok: true, saved: true, meal } : { ok: false };
}

/** One day of the member's food log (ptd.nutrition.day.v1), cleaned. */
export function cleanDayAnswer(b, date) {
  if (!b || typeof b !== 'object') return null;
  if (b.linked === false) return { linked: false, date, meals: [], week: [] };
  if (!Array.isArray(b.meals)) return null;
  const t = b.targets && typeof b.targets === 'object' ? b.targets : {};
  const ad = b.adaptive && typeof b.adaptive === 'object' ? b.adaptive : null;
  return {
    linked: true,
    date: typeof b.date === 'string' && DATE.test(b.date) ? b.date : date,
    targets: { kcal: num(t.kcal), protein_g: num(t.protein_g), carbs_g: num(t.carbs_g), fat_g: num(t.fat_g), goal_type: str(t.goal_type, 24) || null },
    totals: macros(b.totals),
    meals: b.meals.slice(0, 60).map(cleanMeal).filter(Boolean),
    week: (Array.isArray(b.week) ? b.week : []).slice(0, 14)
      .filter(d => d && typeof d.date === 'string' && DATE.test(d.date))
      .map(d => ({ date: d.date, kcal: num(d.kcal), protein: num(d.protein), logged: d.logged !== false })),
    ...(ad ? { adaptive: { ready: ad.ready === true, estimatedTdee: num(ad.estimatedTdee), recommendedKcal: num(ad.recommendedKcal),
      recommendedProteinG: num(ad.recommendedProteinG), trendWeightKg: num(ad.trendWeightKg), note: str(ad.note, 300) } } : {})
  };
}

/**
 * One packaged product as the nutrition service found it by barcode: a name and its numbers for
 * one serving, nothing else. null without a name or without an energy figure.
 */
export function cleanProduct(p) {
  if (!p || typeof p !== 'object') return null;
  const name = str(p.name, 140);
  const kcal = amount(p.kcal, 5000);
  if (!name || kcal === null) return null;
  const code = str(p.barcode, 14);
  const grams = amount(p.serving_g, 5000);
  return {
    ...(/^\d{8,14}$/.test(code) ? { barcode: code } : {}),
    name, serving: str(p.serving, 40), serving_g: grams || null,
    kcal, protein_g: amount(p.protein_g, 1000) ?? 0, carbs_g: amount(p.carbs_g, 1000) ?? 0, fat_g: amount(p.fat_g, 1000) ?? 0,
    fibre_g: amount(p.fibre_g, 1000) ?? 0, source: 'openfoodfacts'
  };
}

/** The answer to a barcode lookup: the product, or not ok (a 404 from the service says not found). */
export function cleanBarcodeAnswer(b) {
  if (!b || typeof b !== 'object' || b.ok !== true || b.found !== true) return { ok: false };
  const product = cleanProduct(b.product);
  return product ? { ok: true, found: true, product } : { ok: false };
}

/**
 * openNutrition, for when it is public: `url` is the instance (NUTRITION_URL), `tokenFor(memberId)`
 * the member's sealed `summary:read` token or null (not linked). Answers are cached `cacheMs`.
 */
export function openNutritionSource({ url, tokenFor = () => null, fetchImpl = globalThis.fetch, cacheMs = 15 * 60000, now = Date.now } = {}) {
  const cache = new Map();
  const errors = new Map();
  const base = String(url || '').replace(/\/+$/, '');
  return {
    id: 'opennutrition',
    status(memberId) {
      if (!base || !tokenFor(memberId)) return 'not-linked';
      return errors.get(memberId) > now() - cacheMs ? 'error' : 'ok';
    },
    async getSummary(memberId, { from, to, fresh = false } = {}) {
      const token = base ? tokenFor(memberId) : null;
      if (!token) return null;
      const f = from || iso(now() - 13 * DAY), t2 = to || iso(now());
      const key = `${memberId}|${f}|${t2}`;
      const hit = cache.get(key);
      if (!fresh && hit && hit.at > now() - cacheMs) return hit.v;
      try {
        const r = await fetchImpl(`${base}/api/v1/integration/summary?from=${f}&to=${t2}`, {
          headers: { Authorization: `Bearer ${token}`, 'X-Member-Id': String(memberId), Accept: 'application/json' }, signal: AbortSignal.timeout?.(5000)
        });
        if (!r.ok) throw new Error('status ' + r.status);
        const body = await r.json();
        if (body?.linked === false) {
          cache.delete(key);
          errors.delete(memberId);
          return { source: 'opennutrition', linked: false, days: [] };
        }
        if (!Array.isArray(body?.days)) throw new Error('invalid nutrition summary');
        const v = { source: 'opennutrition', days: (Array.isArray(body?.days) ? body.days : []).map(cleanDay).filter(Boolean).slice(0, 62),
          ...(body?.checkin && typeof body.checkin === 'object' ? { checkin: { trend: num(body.checkin.trend), expenditure: num(body.checkin.expenditure), note: String(body.checkin.note || '').slice(0, 300) } } : {}) };
        cache.set(key, { at: now(), v });
        errors.delete(memberId);
        return v;
      } catch {
        errors.set(memberId, now());
        return null;
      }
    },
    // The member's own food log. Never cached: a meal just logged has to be in the next answer.
    async getDay(memberId, { date } = {}) {
      const r = await call(memberId, 'GET', '/api/v1/integration/nutrition/day?date=' + encodeURIComponent(date || iso(now())));
      if (!r || r.status !== 200) return null;
      return cleanDayAnswer(r.body, date || iso(now()));
    },
    // A photo is read by a vision model on the other side, so this one gets the long wait.
    async logMeal(memberId, body) {
      const r = await call(memberId, 'POST', '/api/v1/integration/nutrition/log', body, body?.imageBase64 || body?.fixResults ? 40000 : 10000);
      return r && { status: r.status, body: cleanMealAnswer(r.body) };
    },
    async deleteMeal(memberId, id) {
      const r = await call(memberId, 'DELETE', '/api/v1/integration/nutrition/log?id=' + encodeURIComponent(id));
      return r && gone(r);
    },
    async restoreMeal(memberId, id) {
      const r = await call(memberId, 'PATCH', '/api/v1/integration/nutrition/log', { restoreId: id });
      return r && gone(r);
    },
    async setTargets(memberId, targets) {
      const r = await call(memberId, 'POST', '/api/v1/integration/nutrition/targets', targets);
      return r && { status: r.status, body: { ok: r.status === 200 && r.body?.ok !== false } };
    },
    // A barcode the member typed or scanned (checked by the route: 8 to 14 digits). Read only.
    async lookupBarcode(memberId, code) {
      const r = await call(memberId, 'GET', '/api/v1/integration/nutrition/barcode?code=' + encodeURIComponent(code));
      return r && { status: r.status, body: cleanBarcodeAnswer(r.body) };
    },
    // The phone's APNs/FCM token, for a phone without a Zone B session of its own (it signed in
    // before Zone B sessions were kept on the device, or the session expired). Zone B owns
    // push_tokens; it maps this member through opengym_links. { status, linked } or null.
    async registerPush(memberId, { token, platform }) {
      const r = await call(memberId, 'POST', '/api/v1/integration/push/register', { token, platform }, 10000);
      return r && { status: r.status, linked: r.body?.linked === true && r.body?.ok === true };
    },
    // Sign-out and account switch on such a phone: the token must stop reaching this member.
    async deregisterPush(memberId, token) {
      const r = await call(memberId, 'DELETE', '/api/v1/integration/push/register', { token }, 6000);
      return r && { status: r.status, ok: r.status === 200 && r.body?.ok === true };
    }
  };

  // A delete or a restore that found no such meal answers 200 with ok: false over there; here that is a 404.
  function gone(r) {
    const ok = r.status === 200 && r.body?.ok !== false;
    return { status: r.status === 200 && !ok ? 404 : r.status, body: { ok } };
  }

  // One request on the member's behalf: { status, body } with whatever JSON came back, or null when
  // nobody is linked to ask for, or the other side could not be reached at all.
  async function call(memberId, method, path, body, timeoutMs = 8000) {
    const token = base ? tokenFor(memberId) : null;
    if (!token) return null;
    try {
      const r = await fetchImpl(base + path, {
        method,
        headers: { Authorization: `Bearer ${token}`, 'X-Member-Id': String(memberId), Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout?.(timeoutMs)
      });
      let parsed = null;
      try { parsed = await r.json(); } catch { parsed = null; }
      return { status: r.status, body: parsed };
    } catch {
      return null;
    }
  }
}

/** The source this server uses (NUTRITION_SOURCE). Without one, or an unknown one, nullSource. */
export function nutritionSourceFrom(env = process.env, deps = {}) {
  if (env.NUTRITION_SOURCE === 'opennutrition' && env.NUTRITION_URL) {
    const svcToken = String(env.NUTRITION_SERVICE_TOKEN || '').trim();
    const tokenFor = deps.tokenFor || (svcToken ? () => svcToken : () => null);
    return openNutritionSource({ url: env.NUTRITION_URL, ...deps, tokenFor });
  }
  return nullSource;
}
