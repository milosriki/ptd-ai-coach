// The Food Studio's arithmetic (views/FoodStudio.jsx). Pure: every number the screen shows is
// worked out here from the day the server answered and the rows the member edited, so a test can
// pin each one. Nothing here guesses: where a figure is not known it is null, never a default.
//
// One rule runs through all of it: a meal's totals ARE the sum of its ingredient rows, each row
// rounded to a tenth first. Whatever is edited (a portion, an added spoon of oil), the meal can
// never disagree with the list under it.

const r1 = v => Math.round((Number(v) || 0) * 10) / 10
const pos = v => Math.max(0, Number(v) || 0)
const MACROS = ['kcal', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g', 'sugar_g', 'ethanol_g']

// ---------------------------------------------------------------- ingredient rows --

let seq = 0
const rowId = () => 'r' + (++seq).toString(36)

/**
 * One ingredient row. Its numbers are for `baseQty` of `unit`; `qty` is how much is on the plate.
 * A row read from a photo comes in grams; a spoon of oil in tbsp; anything else as one serving.
 */
export function makeRow({ id, name, unit = 'serving', qty, baseQty, kcal = 0, protein_g = 0, carbs_g = 0, fat_g = 0, fibre_g = 0, sugar_g = 0, sodium_mg = 0, ethanol_g = 0 }) {
  const base = pos(baseQty) || pos(qty) || 1
  return {
    id: id || rowId(), name: String(name || '').trim().slice(0, 80) || 'Item', unit, qty: qty == null ? base : pos(qty), baseQty: base,
    kcal: pos(kcal), protein_g: pos(protein_g), carbs_g: pos(carbs_g), fat_g: pos(fat_g), fibre_g: pos(fibre_g),
    sugar_g: pos(sugar_g), sodium_mg: pos(sodium_mg), ethanol_g: pos(ethanol_g),
  }
}

/** What a row adds to the meal at its current portion: each figure rounded to a tenth (sodium to 1 mg). */
export function rowTotals(row) {
  const k = row.baseQty > 0 ? pos(row.qty) / row.baseQty : 1
  const out = {}
  for (const m of MACROS) out[m] = r1(row[m] * k)
  out.sodium_mg = Math.round(row.sodium_mg * k)
  return out
}

/** The meal: the exact sum of its rows, to a tenth. Net carbs are carbs less fibre, never below 0. */
export function mealTotals(rows) {
  const sum = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fibre_g: 0, sugar_g: 0, ethanol_g: 0, sodium_mg: 0 }
  for (const row of rows || []) {
    const t = rowTotals(row)
    for (const k of Object.keys(sum)) sum[k] += t[k]
  }
  for (const m of MACROS) sum[m] = r1(sum[m])
  sum.sodium_mg = Math.round(sum.sodium_mg)
  sum.net_carbs_g = Math.max(0, r1(sum.carbs_g - sum.fibre_g))
  return sum
}

/** How far one tap of - or + moves a portion: 10 g, half a spoon or cup, one of anything counted. */
export function stepFor(unit) {
  if (unit === 'g' || unit === 'ml') return 10
  if (unit === 'tbsp' || unit === 'cup' || unit === 'serving' || unit === 'scoop') return 0.5
  return 1
}

/** The rows with one portion changed. A portion never goes below zero; at zero the row stays, greyed. */
export function setPortion(rows, id, qty) {
  return rows.map(r => (r.id === id ? { ...r, qty: Math.round(pos(qty) * 100) / 100 } : r))
}
export const stepPortion = (rows, id, dir) => {
  const row = rows.find(r => r.id === id)
  return row ? setPortion(rows, id, row.qty + dir * stepFor(row.unit)) : rows
}
export const removeRow = (rows, id) => rows.filter(r => r.id !== id)

// ---------------------------------------------------------------- cooking fat chips --
// What a photo cannot see: the oil in the pan, the butter on the bread, the dressing. One tap adds
// it as a row of its own, so the meal still equals its list. A second tap adds another portion.

export const FAT_CHIPS = [
  { id: 'oil', kcal: 119, row: { name: 'Cooking olive oil', unit: 'tbsp', qty: 1, baseQty: 1, kcal: 119, protein_g: 0, carbs_g: 0, fat_g: 13.5 } },
  { id: 'butter', kcal: 102, row: { name: 'Cooking butter', unit: 'tbsp', qty: 1, baseQty: 1, kcal: 102, protein_g: 0.1, carbs_g: 0, fat_g: 11.5, sodium_mg: 90 } },
  { id: 'sauce', kcal: 90, row: { name: 'Sauce or dressing', unit: 'tbsp', qty: 2, baseQty: 2, kcal: 90, protein_g: 0.6, carbs_g: 4.0, fat_g: 8.0, sugar_g: 1.8, sodium_mg: 210 } },
]

export function addFatChip(rows, chipId) {
  const chip = FAT_CHIPS.find(c => c.id === chipId)
  if (!chip) return rows
  const at = rows.findIndex(r => r.name === chip.row.name)
  if (at >= 0) return rows.map((r, i) => (i === at ? { ...r, qty: r.qty + chip.row.baseQty } : r))
  return [...rows, makeRow(chip.row)]
}

// ---------------------------------------------------------------- drafts --
// A draft is what the confirm sheet edits: a title, where it came from, and rows.

/**
 * A draft from what a photo was read as. The reading's own totals are kept: where its rows carry
 * less than the meal (a row without carbs or fat), the difference is spread over the rows by their
 * share of the energy, so the list adds up to the meal from the first moment.
 */
export function draftFromAnalyzed(a, source = 'photo_ai') {
  const items = Array.isArray(a?.items) ? a.items.filter(it => it && it.name) : []
  let rows = items.map(it => {
    const grams = pos(it.grams)
    return makeRow({ name: it.name, unit: grams ? 'g' : it.unit || 'serving', qty: grams || pos(it.qty) || 1, baseQty: grams || pos(it.qty) || 1,
      kcal: it.kcal, protein_g: it.protein_g, carbs_g: it.carbs_g, fat_g: it.fat_g, fibre_g: it.fibre_g, sugar_g: it.sugar_g, sodium_mg: it.sodium_mg, ethanol_g: it.ethanol_g })
  })
  const total = { kcal: pos(a?.kcal), protein_g: pos(a?.protein_g), carbs_g: pos(a?.carbs_g), fat_g: pos(a?.fat_g), fibre_g: pos(a?.fibre_g), ethanol_g: pos(a?.ethanol_g) }
  if (!rows.length) rows = [makeRow({ name: a?.title || 'Meal', unit: 'serving', qty: 1, baseQty: 1, ...total })]
  else rows = reconcile(rows, total)
  return { title: String(a?.title || '').trim().slice(0, 140) || rows[0].name, source, rows, coachTip: a?.coachTip || '', labelBetter: a?.shouldUseLabelScanner === true }
}

// Bring the rows up (or down) to the meal's stated totals, macro by macro. A macro the rows do not
// have at all is shared out by energy; one they have is scaled.
function reconcile(rows, total) {
  const energy = rows.reduce((a, r) => a + r.kcal, 0)
  const out = rows.map(r => ({ ...r }))
  for (const m of ['kcal', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g', 'ethanol_g']) {
    const want = total[m]
    if (!(want > 0)) continue
    const have = out.reduce((a, r) => a + r[m], 0)
    if (Math.abs(have - want) <= 0.05) continue
    if (have > 0) for (const r of out) r[m] = r[m] * want / have
    else for (const r of out) r[m] = want * (energy > 0 ? r.kcal / energy : 1 / out.length)
  }
  // The last tenth: rounding row by row can leave the sum a tenth off the stated total. The largest row takes it.
  for (const m of ['kcal', 'protein_g', 'carbs_g', 'fat_g']) {
    if (!(total[m] > 0)) continue
    const gap = r1(total[m]) - r1(out.reduce((a, r) => a + r1(r[m]), 0))
    if (Math.abs(gap) >= 0.05 && Math.abs(gap) < 1) {
      const big = out.reduce((a, r) => (r[m] > a[m] ? r : a), out[0])
      big[m] = Math.max(0, r1(big[m]) + gap)
    }
  }
  return out
}

/** A stored meal back into a draft (to show its rows). A meal stored without rows is one row. */
export function draftFromMeal(meal) {
  return draftFromAnalyzed({ title: meal.title, kcal: meal.kcal, protein_g: meal.protein_g, carbs_g: meal.carbs_g, fat_g: meal.fat_g, fibre_g: meal.fibre_g, items: meal.items }, meal.source || 'manual')
}

/**
 * A packaged product found by its barcode, as a draft for the confirm sheet: one row for the
 * label's serving, in grams (or ml) when the label gives a figure so the portion can be stepped,
 * one serving otherwise. The member checks and edits it before anything is stored.
 */
export function draftFromProduct(p, code) {
  const name = String(p?.name || '').trim().slice(0, 140) || String(code || '')
  const serving = String(p?.serving || '').trim().slice(0, 40)
  const grams = pos(p?.serving_g)
  const row = makeRow({ name: serving ? `${name} (${serving})` : name, unit: grams ? 'g' : 'serving', qty: grams || 1, baseQty: grams || 1,
    kcal: p?.kcal, protein_g: p?.protein_g, carbs_g: p?.carbs_g, fat_g: p?.fat_g, fibre_g: p?.fibre_g })
  return { title: name, source: 'barcode', barcode: String(p?.barcode || code || ''), rows: [row], coachTip: '', labelBetter: false }
}

/** What is sent to store a draft: its totals (the sum of the rows) and the rows as they stand. */
export function mealPayload(draft, { date, slot } = {}) {
  const rows = draft.rows.filter(r => r.qty > 0)
  const t = mealTotals(rows)
  return {
    save: true, title: draft.title, source: draft.source, ...(slot ? { meal_slot: slot } : {}), ...(date ? { logged_date: date } : {}),
    ...(draft.barcode ? { barcode: draft.barcode } : {}),
    kcal: t.kcal, protein_g: t.protein_g, carbs_g: t.carbs_g, fat_g: t.fat_g, fibre_g: t.fibre_g, ...(t.ethanol_g > 0 ? { ethanol_g: t.ethanol_g } : {}),
    items: rows.map(r => {
      const x = rowTotals(r)
      return { name: r.name, ...(r.unit === 'g' ? { grams: r.qty } : { qty: r.qty, unit: r.unit }), kcal: x.kcal, protein_g: x.protein_g, carbs_g: x.carbs_g, fat_g: x.fat_g,
        ...(x.fibre_g ? { fibre_g: x.fibre_g } : {}), ...(x.sugar_g ? { sugar_g: x.sugar_g } : {}), ...(x.sodium_mg ? { sodium_mg: x.sodium_mg } : {}), ...(x.ethanol_g ? { ethanol_g: x.ethanol_g } : {}) }
    }),
  }
}

/** The reading as it is sent back with a correction: the draft's current state, not the first answer. */
export function previousFoodData(draft) {
  const p = mealPayload(draft)
  return { title: p.title, kcal: p.kcal, protein_g: p.protein_g, carbs_g: p.carbs_g, fat_g: p.fat_g, fibre_g: p.fibre_g, ...(p.ethanol_g ? { ethanol_g: p.ethanol_g } : {}), items: p.items }
}

/** Which meal of the day a clock time belongs to. */
export function slotAt(hour) {
  if (hour >= 4 && hour < 11) return 'breakfast'
  if (hour >= 11 && hour < 16) return 'lunch'
  if (hour >= 18 && hour < 23) return 'dinner'
  return 'snack'
}

// ---------------------------------------------------------------- a correction in words --

/**
 * The corrections that need no second look at the photo: "half", "double", "no rice", "remove the
 * sauce". Answers the new rows, or null when the words ask for something only a re-read can do.
 */
export function quickFix(rows, instruction) {
  const s = String(instruction || '').toLowerCase().trim()
  if (!s) return null
  if (/\bhalf\b/.test(s)) return rows.map(r => ({ ...r, qty: Math.round(r.qty * 50) / 100 }))
  if (/\bdouble\b|\btwice\b/.test(s)) return rows.map(r => ({ ...r, qty: Math.round(r.qty * 200) / 100 }))
  const drop = /^(?:no|remove|without)\s+(?:the\s+)?(.+)$/.exec(s)
  if (drop) {
    const word = drop[1].replace(/[.!]+$/, '').trim()
    const kept = rows.filter(r => !r.name.toLowerCase().includes(word))
    return kept.length && kept.length < rows.length ? kept : null
  }
  return null
}

// ---------------------------------------------------------------- the meal's health score --
// Five things about one meal, each good, fair or to watch, and one figure from 1 to 10.

const grade = (v, good, fair, lowerIsBetter = true) => (lowerIsBetter ? (v <= good ? 'good' : v <= fair ? 'fair' : 'watch') : (v >= good ? 'good' : v >= fair ? 'fair' : 'watch'))

// A reading does not always say how much sugar, salt or fibre is on the plate. A total of exactly 0
// is treated as "not measured", not as "none": it earns no bonus, costs no penalty, and its factor
// reads as not measured. With none of the three measured there is no score at all, because a 10 for
// a meal nobody measured would be made up.
export function healthScore(rows, { packaged = false } = {}) {
  const t = mealTotals(rows)
  const sugarKnown = t.sugar_g > 0, sodiumKnown = t.sodium_mg > 0, fibreKnown = t.fibre_g > 0
  const measured = sugarKnown || sodiumKnown || fibreKnown
  let score = 7.2
  if (sugarKnown) { if (t.sugar_g <= 8) score += 0.9; else if (t.sugar_g > 18) score -= 1.6 }
  if (fibreKnown) { if (t.fibre_g >= 5) score += 0.8; else if (t.fibre_g < 2.5) score -= 0.7 }
  if (sodiumKnown) { if (t.sodium_mg <= 600) score += 0.5; else if (t.sodium_mg > 950) score -= 0.8 }
  if (t.protein_g >= 28) score += 0.7
  if (t.ethanol_g > 0) score -= 1.2
  if (packaged) score -= 0.4
  return {
    score: measured ? Math.max(1, Math.min(10, Math.round(score))) : null,
    factors: [
      { id: 'processing', quality: packaged ? 'fair' : 'good', value: packaged ? 7 : 9, unit: '/10' },
      { id: 'sugar', quality: sugarKnown ? grade(t.sugar_g, 8, 18) : 'unknown', value: sugarKnown ? t.sugar_g : null, unit: 'g' },
      { id: 'netCarbs', quality: grade(t.net_carbs_g, 35, 60), value: t.net_carbs_g, unit: 'g' },
      { id: 'sodium', quality: sodiumKnown ? grade(t.sodium_mg, 600, 950) : 'unknown', value: sodiumKnown ? t.sodium_mg : null, unit: 'mg' },
      { id: 'fibre', quality: fibreKnown ? grade(t.fibre_g, 5, 2.5, false) : 'unknown', value: fibreKnown ? t.fibre_g : null, unit: 'g' },
    ],
    // Which plain tips fit, as keys the screen words (so they can be translated). A tip about a
    // figure that was not measured is left out.
    tips: [
      t.protein_g >= 28 ? 'proteinGood' : 'proteinMore',
      ...(sugarKnown ? [t.sugar_g <= 8 ? 'sugarLow' : 'sugarTrim'] : []),
      ...(fibreKnown ? [t.fibre_g >= 5 ? 'fibreGood' : 'fibreAdd'] : []),
    ],
    totals: t,
  }
}

/** Whether a meal's numbers came off a pack: a barcode, a nutrition label, or a photo reading that said so. */
export const isPackaged = draft => ['barcode', 'label'].includes(provenanceOf(draft?.source)) || draft?.labelBetter === true

/** The one health score for a meal: a draft on the confirm sheet, or a stored meal in the day's feed (draftFromMeal). */
export const mealHealth = draft => healthScore(draft?.rows || [], { packaged: isPackaged(draft) })

// ---------------------------------------------------------------- the daily score --
// How the day's energy splits across protein, carbs and fat against the split of the targets. It
// waits until enough is eaten to mean something, and eating more protein than planned never
// counts against you.

const GOALS = { fat_loss: 'lose', lose: 'lose', cut: 'lose', maintain: 'maintain', maintenance: 'maintain', recomp: 'maintain', muscle_gain: 'gain', gain: 'gain', bulk: 'gain' }
export const goalOf = goalType => GOALS[String(goalType || '').toLowerCase()] || 'maintain'
export const scoreGate = sex => (sex === 'female' ? 300 : 400)

export function dailyScore({ consumed, targets, sex = 'male', goal = 'maintain', phase = 'intraday' }) {
  const gate = scoreGate(sex)
  const eaten = pos(consumed?.kcal)
  const tp = pos(targets?.protein_g), tc = pos(targets?.carbs_g), tf = pos(targets?.fat_g)
  const targetMacroKcal = tp * 4 + tc * 4 + tf * 9
  if (eaten < gate || !(targetMacroKcal > 0)) return { gated: true, gate, toUnlock: Math.max(0, gate - Math.floor(eaten)), score: null, band: null, components: [] }
  const specs = [['protein', true, pos(consumed.protein_g), tp, 4], ['carbs', false, pos(consumed.carbs_g), tc, 4], ['fat', false, pos(consumed.fat_g), tf, 9]]
  let total = 0
  const components = specs.map(([id, isProtein, eatenG, targetG, perG]) => {
    const targetShare = (targetG * perG) / targetMacroKcal
    const actualShare = (eatenG * perG) / Math.max(1, eaten)
    // More protein than the plan is never a miss.
    const diff = isProtein && actualShare >= targetShare ? 0 : Math.abs(actualShare - targetShare)
    const score = Math.max(0, Math.min(1, 1 - diff / Math.max(0.18, targetShare * 0.75)))
    total += score
    return { id, score, status: score >= 0.8 ? 'onTrack' : score >= 0.6 ? 'okay' : 'adjust', actualPct: Math.round(actualShare * 1000) / 10, targetPct: Math.round(targetShare * 1000) / 10 }
  })
  let mean = total / components.length
  const ratio = eaten / Math.max(1, pos(targets?.kcal))
  const ceiling = goal === 'lose' ? 1.05 : goal === 'maintain' ? 1.10 : 1.18
  const floor = goal === 'lose' ? 0.75 : goal === 'maintain' ? 0.85 : 0.90
  const over = pos(targets?.kcal) > 0 && ratio > ceiling
  if (over) mean = Math.max(0.2, mean - Math.min(0.35, (ratio - ceiling) * 1.4))
  else if (phase === 'dayClose' && pos(targets?.kcal) > 0 && ratio < floor) mean = Math.max(0.2, mean - Math.min(0.25, (floor - ratio) * 0.8))
  const score = Math.round(mean * 100) / 10
  const weak = components.find(c => c.status === 'adjust')
  return { gated: false, gate, toUnlock: 0, score, band: score >= 8 ? 'strong' : score >= 6 ? 'solid' : 'adjust', components, over, weak: over ? null : weak?.id || null }
}

// ---------------------------------------------------------------- the day's budget --

export const ROLLOVER_CAP = 200

/** Today's calories to eat: the target, plus up to 200 of what yesterday left over, plus training burn when switched on. */
export function calorieBudget({ base, rollover = false, yesterdayUnused = 0, burnBack = false, burned = 0 }) {
  if (!(pos(base) > 0)) return null
  return Math.round(pos(base) + (rollover ? Math.min(ROLLOVER_CAP, pos(yesterdayUnused)) : 0) + (burnBack ? pos(burned) : 0))
}

/** What yesterday left unused, from the week the server sent. 0 when yesterday was not logged. */
export function yesterdayUnused(week, date, target) {
  const y = shiftDate(date, -1)
  const day = (week || []).find(d => d.date === y)
  if (!day || day.logged === false || day.kcal == null || !(pos(target) > 0)) return 0
  return Math.max(0, Math.round(pos(target) - pos(day.kcal)))
}

/** The ring: calories left and eaten, and how full it is. Going over is `over`, never a negative "left". */
export function caloriesView({ budget, eaten }) {
  const e = Math.round(pos(eaten))
  if (budget == null) return { known: false, eaten: e, left: null, over: 0, pct: 0 }
  const left = budget - e
  return { known: true, eaten: e, left: Math.max(0, left), over: Math.max(0, -left), pct: budget > 0 ? Math.min(1, e / budget) : 0 }
}

/** A macro card: grams left of its target (or over), and how full its ring is. */
export function macroView(eaten, target) {
  const e = r1(eaten)
  if (!(pos(target) > 0)) return { known: false, eaten: e, left: null, over: 0, pct: 0 }
  const left = r1(pos(target) - e)
  return { known: true, eaten: e, left: Math.max(0, left), over: Math.max(0, r1(-left)), pct: Math.min(1, e / target) }
}

// ---------------------------------------------------------------- the weekly bank --
// The target of each logged day of the last seven against what was eaten on them. One heavy day
// is a withdrawal, not a failure: the bank says how much room is left, or how gently to even it
// out. A day with nothing logged is not a day of eating nothing, so it adds no room, and the
// bank waits for a second logged day: on the first there is only today, which is not a bank.

export const BANK_MIN_DAYS = 2
const loggedDay = d => d?.logged === true || (d?.logged !== false && pos(d?.kcal) > 0)

export function weeklyBank({ dailyTarget, week, rolloverBonus = 0 }) {
  if (!(pos(dailyTarget) > 0)) return null
  const days = (week || []).slice(-7).filter(loggedDay)
  if (days.length < BANK_MIN_DAYS) return null
  const consumed = Math.round(days.reduce((a, d) => a + pos(d.kcal), 0))
  const budget = Math.max(1200, Math.round(pos(dailyTarget))) * days.length + Math.min(ROLLOVER_CAP, pos(rolloverBonus))
  const remaining = budget - consumed
  return {
    days: days.length, budget, consumed, remaining, over: remaining < 0,
    // spread over three days either way: what is free to use, or how much lighter to go
    perDay: Math.round(Math.abs(remaining) / 3),
    pct: Math.min(1, consumed / budget),
  }
}

// ---------------------------------------------------------------- dates --

const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
/** A calendar date moved by whole days, without the clock or the timezone getting a say. */
export function shiftDate(date, days) {
  const [y, m, d] = String(date).split('-').map(Number)
  return iso(new Date(y, m - 1, d + days, 12))
}
/** The seven days ending on `today`, oldest first, each with what the week says about it. */
export function weekStrip(today, week = []) {
  const by = new Map((week || []).map(d => [d.date, d]))
  const out = []
  for (let i = 6; i >= 0; i--) {
    const date = shiftDate(today, -i)
    const [y, m, d] = date.split('-').map(Number)
    const day = by.get(date)
    out.push({ date, dayNum: d, weekday: new Date(y, m - 1, d, 12).getDay(), logged: !!day && day.logged !== false && pos(day.kcal) > 0, kcal: day ? day.kcal : null, today: date === today })
  }
  return out
}

// ---------------------------------------------------------------- water --

export const WATER_STEP_ML = 250
export const WATER_GOAL_ML = 2500
/** The water map with `ml` more on a day (never below zero, never past ten litres). Old days are pruned to 30. */
export function addWater(map, date, ml = WATER_STEP_ML) {
  const next = { ...(map && typeof map === 'object' ? map : {}) }
  next[date] = Math.max(0, Math.min(10000, pos(next[date]) + ml))
  const keys = Object.keys(next).sort()
  for (const k of keys.slice(0, Math.max(0, keys.length - 30))) delete next[k]
  return next
}
export const waterOn = (map, date) => pos(map?.[date])
export const litres = ml => Math.round(pos(ml) / 100) / 10

// ---------------------------------------------------------------- fasting --

export const FAST_PLANS = [{ id: '12:12', hours: 12 }, { id: '14:10', hours: 14 }, { id: '16:8', hours: 16 }, { id: '18:6', hours: 18 }]
export const fastPlan = id => FAST_PLANS.find(p => p.id === id) || FAST_PLANS[2]

/** Where a fast stands at `now`: not running, running (how far), or past its target. */
export function fastingState(fast, now) {
  const plan = fastPlan(fast?.plan)
  const targetMs = plan.hours * 3600000
  const started = Number(fast?.startedAt) || 0
  if (!started || started > now) return { running: false, plan: plan.id, hours: plan.hours, eatHours: 24 - plan.hours, elapsedMs: 0, leftMs: targetMs, pct: 0, done: false }
  const elapsedMs = now - started
  return { running: true, plan: plan.id, hours: plan.hours, eatHours: 24 - plan.hours, elapsedMs, leftMs: Math.max(0, targetMs - elapsedMs), pct: Math.min(1, elapsedMs / targetMs), done: elapsedMs >= targetMs }
}
/** "13 h 05 min" from milliseconds. */
export function hoursMinutes(ms) {
  const total = Math.max(0, Math.floor(ms / 60000))
  return { h: Math.floor(total / 60), m: total % 60 }
}

// ---------------------------------------------------------------- a meal in words --
// "two eggs on toast with labneh" into rows, with no network. Each staple is a usual portion; the
// member corrects the portions on the confirm sheet. The list leans on what is eaten in the Gulf.

const STAPLES = [
  [/\begg/, { name: 'Eggs', unit: 'piece', qty: 2, baseQty: 2, kcal: 144, protein_g: 12.6, carbs_g: 0.8, fat_g: 9.6, sugar_g: 0.4, sodium_mg: 140 }],
  [/toast|sourdough|\bbread\b/, { name: 'Sourdough toast', unit: 'piece', qty: 1, baseQty: 1, kcal: 120, protein_g: 4.5, carbs_g: 23, fat_g: 0.8, fibre_g: 1.8, sugar_g: 1, sodium_mg: 230 }],
  [/khubz|pita|arabic bread|saj/, { name: 'Arabic bread', unit: 'piece', qty: 1, baseQty: 1, kcal: 165, protein_g: 5.5, carbs_g: 33, fat_g: 0.7, fibre_g: 1.3, sugar_g: 0.8, sodium_mg: 320 }],
  [/avocado/, { name: 'Avocado', unit: 'g', qty: 75, baseQty: 75, kcal: 120, protein_g: 1.5, carbs_g: 6.4, fat_g: 11, fibre_g: 5, sugar_g: 0.5, sodium_mg: 5 }],
  [/shawarma/, { name: 'Chicken shawarma', unit: 'g', qty: 180, baseQty: 180, kcal: 280, protein_g: 52, carbs_g: 2, fat_g: 6, sodium_mg: 260 }],
  [/tawook|taouk/, { name: 'Shish tawook', unit: 'g', qty: 180, baseQty: 180, kcal: 270, protein_g: 46, carbs_g: 3, fat_g: 8, sodium_mg: 420 }],
  [/chicken/, { name: 'Grilled chicken breast', unit: 'g', qty: 180, baseQty: 180, kcal: 280, protein_g: 52, carbs_g: 2, fat_g: 6, sodium_mg: 260 }, /shawarma|tawook|taouk|machboos|machbous|kabsa|biryani/],
  [/kofta|kafta/, { name: 'Beef kofta', unit: 'g', qty: 160, baseQty: 160, kcal: 380, protein_g: 28, carbs_g: 4, fat_g: 28, sodium_mg: 520 }],
  [/steak|\bbeef\b|ribeye|kebab/, { name: 'Grilled beef', unit: 'g', qty: 200, baseQty: 200, kcal: 390, protein_g: 50, carbs_g: 0, fat_g: 20, sodium_mg: 240 }, /machboos|machbous|kabsa|biryani/],
  [/lamb|ouzi|mandi/, { name: 'Slow-cooked lamb', unit: 'g', qty: 170, baseQty: 170, kcal: 410, protein_g: 38, carbs_g: 0, fat_g: 28, sodium_mg: 180 }, /machboos|machbous|kabsa|biryani/],
  [/hammour|sea ?bass|seabream|\bfish\b/, { name: 'Grilled white fish', unit: 'g', qty: 180, baseQty: 180, kcal: 210, protein_g: 40, carbs_g: 0, fat_g: 5, sodium_mg: 150 }, /sushi/],
  [/salmon/, { name: 'Salmon', unit: 'g', qty: 170, baseQty: 170, kcal: 350, protein_g: 34, carbs_g: 0, fat_g: 22, sodium_mg: 105 }],
  [/shrimp|prawn/, { name: 'Grilled shrimp', unit: 'g', qty: 160, baseQty: 160, kcal: 165, protein_g: 35, carbs_g: 1, fat_g: 2, sodium_mg: 310 }],
  [/sushi/, { name: 'Sushi roll', unit: 'serving', qty: 1, baseQty: 1, kcal: 320, protein_g: 32, carbs_g: 36, fat_g: 6, fibre_g: 2, sodium_mg: 480 }],
  [/tuna/, { name: 'Tuna', unit: 'g', qty: 150, baseQty: 150, kcal: 195, protein_g: 42, carbs_g: 0, fat_g: 2, sodium_mg: 320 }],
  [/machboos|machbous|kabsa|biryani/, { name: 'Spiced rice with meat', unit: 'serving', qty: 1, baseQty: 1, kcal: 640, protein_g: 34, carbs_g: 78, fat_g: 20, fibre_g: 3, sugar_g: 4, sodium_mg: 880 }],
  [/quinoa|\brice\b/, { name: 'Cooked rice or grains', unit: 'cup', qty: 1, baseQty: 1, kcal: 215, protein_g: 7, carbs_g: 41, fat_g: 2.5, fibre_g: 4, sugar_g: 0.4, sodium_mg: 12 }],
  [/\boat|porridge/, { name: 'Rolled oats', unit: 'g', qty: 60, baseQty: 60, kcal: 228, protein_g: 8, carbs_g: 40, fat_g: 4, fibre_g: 6, sugar_g: 0.8, sodium_mg: 5 }],
  [/whey|protein shake|\bshake\b/, { name: 'Whey protein', unit: 'scoop', qty: 1, baseQty: 1, kcal: 120, protein_g: 27, carbs_g: 1, fat_g: 0.5, sugar_g: 0.5, sodium_mg: 95 }],
  [/labneh/, { name: 'Labneh', unit: 'g', qty: 60, baseQty: 60, kcal: 95, protein_g: 5, carbs_g: 3, fat_g: 7, sugar_g: 2.5, sodium_mg: 150 }],
  [/yog(h)?urt|laban/, { name: 'Greek yogurt', unit: 'g', qty: 170, baseQty: 170, kcal: 105, protein_g: 17, carbs_g: 6, fat_g: 1, sugar_g: 5, sodium_mg: 65 }],
  [/halloumi/, { name: 'Grilled halloumi', unit: 'g', qty: 60, baseQty: 60, kcal: 190, protein_g: 13, carbs_g: 1.5, fat_g: 15, sodium_mg: 720 }],
  [/hummus|tahini/, { name: 'Hummus', unit: 'tbsp', qty: 3, baseQty: 3, kcal: 105, protein_g: 3.5, carbs_g: 9, fat_g: 6, fibre_g: 2.5, sodium_mg: 180 }],
  [/moutabal|baba ?gh?anou[sj]h?/, { name: 'Moutabal', unit: 'tbsp', qty: 3, baseQty: 3, kcal: 90, protein_g: 2, carbs_g: 6, fat_g: 7, fibre_g: 2.5, sodium_mg: 190 }],
  [/falafel/, { name: 'Falafel', unit: 'piece', qty: 4, baseQty: 4, kcal: 230, protein_g: 9, carbs_g: 22, fat_g: 12, fibre_g: 5, sugar_g: 1, sodium_mg: 400 }],
  [/fattoush|tabbouleh|tabouli|salad|broccoli|spinach|greens/, { name: 'Salad and vegetables', unit: 'cup', qty: 2, baseQty: 2, kcal: 48, protein_g: 3.5, carbs_g: 8, fat_g: 0.4, fibre_g: 4.5, sugar_g: 2, sodium_mg: 45 }],
  [/lentil|\bdal\b|daal/, { name: 'Lentil soup', unit: 'cup', qty: 1, baseQty: 1, kcal: 180, protein_g: 12, carbs_g: 28, fat_g: 3, fibre_g: 8, sugar_g: 2, sodium_mg: 480 }],
  [/manakish|manaeesh|man[o']?ushe/, { name: 'Zaatar manakish', unit: 'piece', qty: 1, baseQty: 1, kcal: 330, protein_g: 8, carbs_g: 44, fat_g: 13, fibre_g: 3, sugar_g: 2, sodium_mg: 560 }],
  [/potato|fries/, { name: 'Potatoes', unit: 'g', qty: 180, baseQty: 180, kcal: 162, protein_g: 3.2, carbs_g: 37, fat_g: 0.2, fibre_g: 5.5, sugar_g: 8, sodium_mg: 65 }],
  [/burger/, { name: 'Beef burger', unit: 'piece', qty: 1, baseQty: 1, kcal: 640, protein_g: 38, carbs_g: 44, fat_g: 34, fibre_g: 2.5, sugar_g: 7, sodium_mg: 890 }],
  [/pizza/, { name: 'Margherita pizza', unit: 'slice', qty: 2, baseQty: 2, kcal: 540, protein_g: 22, carbs_g: 66, fat_g: 20, fibre_g: 3, sugar_g: 5, sodium_mg: 980 }],
  [/pasta/, { name: 'Pasta with tomato sauce', unit: 'serving', qty: 1, baseQty: 1, kcal: 420, protein_g: 14, carbs_g: 72, fat_g: 8, fibre_g: 4.5, sugar_g: 6, sodium_mg: 420 }],
  [/\bdates?\b/, { name: 'Medjool dates', unit: 'piece', qty: 3, baseQty: 3, kcal: 200, protein_g: 1.3, carbs_g: 54, fat_g: 0.1, fibre_g: 4.8, sugar_g: 48, sodium_mg: 1 }],
  [/banana|berr|\bapple|mango|fruit/, { name: 'Fresh fruit', unit: 'serving', qty: 1, baseQty: 1, kcal: 105, protein_g: 1.2, carbs_g: 26, fat_g: 0.4, fibre_g: 3.8, sugar_g: 16, sodium_mg: 2 }],
  [/kunafa|knafeh|baklava|luqaimat|umm ali/, { name: 'Arabic sweet', unit: 'piece', qty: 1, baseQty: 1, kcal: 390, protein_g: 6, carbs_g: 46, fat_g: 20, fibre_g: 1, sugar_g: 28, sodium_mg: 190 }],
  [/almond|\bnuts?\b|peanut|pistachio|cashew/, { name: 'Nuts', unit: 'g', qty: 30, baseQty: 30, kcal: 175, protein_g: 6.4, carbs_g: 6, fat_g: 15, fibre_g: 3.5, sugar_g: 1.2, sodium_mg: 2 }],
  [/karak|chai/, { name: 'Karak tea', unit: 'cup', qty: 1, baseQty: 1, kcal: 120, protein_g: 3, carbs_g: 17, fat_g: 4.5, sugar_g: 15, sodium_mg: 45 }],
  [/latte|cappuccino|flat white/, { name: 'Milk coffee', unit: 'cup', qty: 1, baseQty: 1, kcal: 115, protein_g: 6, carbs_g: 11, fat_g: 5, sugar_g: 7, sodium_mg: 85 }],
  [/gahwa|qahwa|arabic coffee|espresso|black coffee|americano/, { name: 'Black coffee', unit: 'cup', qty: 1, baseQty: 1, kcal: 4, protein_g: 0.3, carbs_g: 0.5, fat_g: 0, sodium_mg: 4 }],
  [/juice|smoothie/, { name: 'Fresh juice', unit: 'cup', qty: 1, baseQty: 1, kcal: 130, protein_g: 1.5, carbs_g: 30, fat_g: 0.4, fibre_g: 1, sugar_g: 26, sodium_mg: 8 }],
  [/wine|beer|cocktail|whisk(e)?y|vodka|\bgin\b/, { name: 'Wine or spirits', unit: 'serving', qty: 1, baseQty: 1, kcal: 125, protein_g: 0.1, carbs_g: 3.8, fat_g: 0, sugar_g: 1.2, sodium_mg: 6, ethanol_g: 15 }],
]
// "two", "3", "three" in front of a word: the count a portion is multiplied by.
const COUNTS = { a: 1, an: 1, one: 1, two: 2, couple: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5 }

export const STAPLE_COUNT = STAPLES.length

/**
 * Words into a draft: every staple the text names, at its usual portion (or the count said before
 * it). Text that names none of them is one row called what was typed, with no numbers, to be
 * filled in by hand: an invented meal would be worse than an empty one.
 */
export function parseMealText(text) {
  const raw = String(text || '').trim()
  const lower = raw.toLowerCase()
  const rows = []
  for (const [re, staple, unless] of STAPLES) {
    const m = re.exec(lower)
    // The third entry is the dish this food is already part of: the chicken in a chicken shawarma
    // is the shawarma, the lamb in a machboos is the machboos. One food is counted once.
    if (!m || (unless && unless.test(lower))) continue
    const before = lower.slice(Math.max(0, m.index - 14), m.index).trim().split(/\s+/).pop() || ''
    const n = /^\d+(\.\d+)?$/.test(before) ? Number(before) : COUNTS[before]
    const counted = staple.unit === 'piece' || staple.unit === 'slice' || staple.unit === 'cup' || staple.unit === 'scoop' || staple.unit === 'serving'
    rows.push(makeRow(n && counted && n > 0 && n <= 12 ? { ...staple, qty: n * (staple.unit === 'piece' || staple.unit === 'slice' ? 1 : staple.baseQty) } : staple))
  }
  const known = rows.length > 0
  if (!known) rows.push(makeRow({ name: raw.slice(0, 40) || 'Meal', unit: 'serving', qty: 1, baseQty: 1 }))
  return { title: raw.slice(0, 60) || 'Meal', source: 'voice', rows, known }
}

// ---------------------------------------------------------------- recipes for what is in the fridge --

export const RECIPES = [
  {
    id: 'shawarma-bowl', title: 'Chicken shawarma bowl', slot: 'lunch', minutes: 15, image: 'brand/meal_chicken_bowl.jpg', needs: ['chicken', 'labneh', 'yogurt', 'cucumber', 'tomato'],
    steps: ['Season 200 g chicken breast with cumin, paprika, garlic and lemon.', 'Sear five minutes a side until the edges char.', 'Serve over cucumber and tomato salad with a spoon of garlic labneh.'],
    rows: [
      { name: 'Spiced chicken breast', unit: 'g', qty: 200, baseQty: 200, kcal: 310, protein_g: 58, carbs_g: 1, fat_g: 6.5, sodium_mg: 460 },
      { name: 'Garlic labneh', unit: 'g', qty: 45, baseQty: 45, kcal: 62, protein_g: 4.5, carbs_g: 2.5, fat_g: 3.8, sugar_g: 1.5, sodium_mg: 120 },
      { name: 'Cucumber and tomato salad', unit: 'g', qty: 150, baseQty: 150, kcal: 32, protein_g: 1.4, carbs_g: 6.2, fat_g: 0.3, fibre_g: 2.2, sugar_g: 3.4, sodium_mg: 18 },
    ],
  },
  {
    id: 'egg-wrap', title: 'Egg white and avocado wrap', slot: 'breakfast', minutes: 5, image: 'brand/meal_egg_wrap.jpg', needs: ['egg', 'avocado', 'tortilla', 'wrap', 'spinach', 'bread'],
    steps: ['Scramble two eggs and 150 ml egg whites with spinach.', 'Fill a high-fibre wrap with the eggs and 60 g smashed avocado.'],
    rows: [
      { name: 'Eggs and egg whites', unit: 'serving', qty: 1, baseQty: 1, kcal: 220, protein_g: 29, carbs_g: 2, fat_g: 10, sodium_mg: 340 },
      { name: 'High-fibre wrap', unit: 'piece', qty: 1, baseQty: 1, kcal: 110, protein_g: 8, carbs_g: 18, fat_g: 3, fibre_g: 11, sugar_g: 1, sodium_mg: 310 },
      { name: 'Smashed avocado', unit: 'g', qty: 60, baseQty: 60, kcal: 96, protein_g: 1.2, carbs_g: 5.1, fat_g: 8.8, fibre_g: 4, sugar_g: 0.4, sodium_mg: 4 },
    ],
  },
  {
    id: 'salmon-plate', title: 'Glazed salmon with edamame and cauliflower rice', slot: 'dinner', minutes: 20, image: 'brand/meal_salmon_plate.jpg', needs: ['salmon', 'fish', 'edamame', 'cauliflower', 'broccoli'],
    steps: ['Brush the salmon with white miso and ginger and bake at 200 °C for twelve minutes.', 'Fry the cauliflower rice and edamame in a little sesame oil.'],
    rows: [
      { name: 'Glazed salmon', unit: 'g', qty: 180, baseQty: 180, kcal: 372, protein_g: 36, carbs_g: 3, fat_g: 23, sugar_g: 1.8, sodium_mg: 410 },
      { name: 'Shelled edamame', unit: 'g', qty: 80, baseQty: 80, kcal: 98, protein_g: 9.4, carbs_g: 7.2, fat_g: 4.2, fibre_g: 4.2, sugar_g: 1.7, sodium_mg: 5 },
      { name: 'Cauliflower rice', unit: 'g', qty: 180, baseQty: 180, kcal: 45, protein_g: 3.4, carbs_g: 8.9, fat_g: 0.5, fibre_g: 3.6, sugar_g: 3.4, sodium_mg: 54 },
    ],
  },
  {
    id: 'shrimp-quinoa', title: 'Garlic shrimp and quinoa bowl', slot: 'dinner', minutes: 15, image: 'brand/meal_shrimp_quinoa.jpg', needs: ['shrimp', 'prawn', 'quinoa', 'rice', 'greens', 'salad'],
    steps: ['Fry 160 g shrimp with garlic and lemon for three minutes.', 'Serve over a cup of cooked quinoa with greens.'],
    rows: [
      { name: 'Garlic shrimp', unit: 'g', qty: 160, baseQty: 160, kcal: 165, protein_g: 35, carbs_g: 1, fat_g: 2, sodium_mg: 310 },
      { name: 'Cooked quinoa', unit: 'cup', qty: 1, baseQty: 1, kcal: 215, protein_g: 7, carbs_g: 41, fat_g: 2.5, fibre_g: 4, sugar_g: 0.4, sodium_mg: 12 },
      { name: 'Greens', unit: 'cup', qty: 2, baseQty: 2, kcal: 48, protein_g: 3.5, carbs_g: 8, fat_g: 0.4, fibre_g: 4.5, sugar_g: 2, sodium_mg: 45 },
    ],
  },
  {
    id: 'protein-pudding', title: 'Espresso protein pudding', slot: 'snack', minutes: 3, image: 'brand/meal_protein_pudding.jpg', needs: ['yogurt', 'whey', 'protein', 'coffee', 'espresso', 'labneh'],
    steps: ['Whisk a scoop of vanilla whey into 180 g Greek yogurt with a chilled espresso.', 'Top with cacao nibs.'],
    rows: [
      { name: 'Greek yogurt', unit: 'g', qty: 180, baseQty: 180, kcal: 106, protein_g: 18, carbs_g: 6.5, fat_g: 0.4, sugar_g: 5.8, sodium_mg: 65 },
      { name: 'Whey protein', unit: 'scoop', qty: 1, baseQty: 1, kcal: 115, protein_g: 26, carbs_g: 1.2, fat_g: 0.5, sugar_g: 0.5, sodium_mg: 85 },
      { name: 'Espresso and cacao nibs', unit: 'serving', qty: 1, baseQty: 1, kcal: 48, protein_g: 1.2, carbs_g: 3.5, fat_g: 3.4, fibre_g: 2.4, sugar_g: 0.2, sodium_mg: 5 },
    ],
  },
]

/** A recipe as a draft for the confirm sheet. */
export function draftFromRecipe(recipe) {
  return { title: recipe.title, source: 'recipe', rows: recipe.rows.map(r => makeRow(r)), coachTip: '', labelBetter: false }
}
export const recipeTotals = recipe => mealTotals(recipe.rows.map(r => makeRow(r)))

/**
 * The recipes that fit what was found in the fridge, best fit first, each with how many of the
 * found things it uses. With nothing found (or nothing that fits) every recipe is offered, the
 * ones highest in protein first.
 */
export function recipesFor(found) {
  const words = (found || []).map(s => String(s).toLowerCase())
  const scored = RECIPES.map(r => ({ recipe: r, uses: r.needs.filter(n => words.some(w => w.includes(n))).length, protein: recipeTotals(r).protein_g }))
  const fits = scored.filter(s => s.uses > 0)
  return (fits.length ? fits : scored).sort((a, b) => b.uses - a.uses || b.protein - a.protein)
}

// ---------------------------------------------------------------- where a meal came from --

/** The key of the provenance pill for a stored source. The screen words it. */
export function provenanceOf(source) {
  if (source === 'photo_ai' || source === 'photo') return 'photo'
  if (source === 'barcode') return 'barcode'
  if (source === 'label' || source === 'label_ocr') return 'label'
  if (source === 'voice') return 'voice'
  if (source === 'recipe') return 'recipe'
  if (source === 'staple' || source === 'search') return 'staple'
  return 'manual'
}
