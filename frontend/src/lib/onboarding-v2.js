// The member onboarding's own rules (views/CoachIntake.jsx, components/onboarding/): everything
// on those screens that is a number or a decision rather than a drawing. Pure and deterministic:
// the same answers always give the same blueprint, and none of it is asked of a model.
//
// What the Coach reads (the intake profile: goal, experience, days, session length, equipment,
// limits) keeps its own shape in lib/coach.js. The answers here are the member's own settings,
// saved beside it under `ptd…` keys (ptdCoach, ptdTier, ptdEquip, ptdFocus, ptdObstacles,
// ptdRollover, ptdBurnBack, ptdTargets, ptdCommitAt).

// ---------------------------------------------------------------- session tiers and equipment --

/** The four named session lengths, in minutes. */
export const TIER_MINUTES = [20, 30, 45, 60]
export const DEFAULT_TIER = 45

/** The tier a session length belongs to: the nearest one, the shorter of two equally near. */
export function nearestTier(min) {
  const n = Number(min)
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_TIER
  return TIER_MINUTES.reduce((best, m) => (Math.abs(m - n) < Math.abs(best - n) ? m : best), TIER_MINUTES[0])
}

/** True when a session length is exactly one of the tiers (a wheel-picked 90 is nobody's tier). */
export const isTier = min => TIER_MINUTES.includes(Number(min))

// The three equipment presets, as the library's own equipment names (lib/exercises.js `eq`). A
// full gym is the empty list: the intake's rule is that no selection means the whole library.
export const EQUIP_PRESETS = {
  gym: [],
  dumbbells: ['dumbbell', 'body weight'],
  bodyweight: ['body weight'],
}
export const DEFAULT_EQUIP = 'gym'

/** A preset's equipment list, kept to what this app's picker offers. */
export function equipmentFor(preset, available = null) {
  const list = EQUIP_PRESETS[preset] || EQUIP_PRESETS[DEFAULT_EQUIP]
  return available ? list.filter(e => available.includes(e)) : [...list]
}

/** The preset an equipment list reads as; a hand-picked list that is none of them is null. */
export function presetOf(equipment) {
  const have = [...(equipment || [])].sort().join('|')
  for (const [id, list] of Object.entries(EQUIP_PRESETS)) if ([...list].sort().join('|') === have) return id
  return null
}

export const FOCUS_ZONES = ['chest', 'back', 'shoulders', 'arms', 'core', 'glutes', 'legs']
export const OBSTACLES = ['schedule', 'eatingOut', 'travel', 'tracking']

/** A list with `id` switched on or off, kept in the order of `all` and to what `all` knows. */
export function toggleIn(list, id, all) {
  const set = new Set((list || []).filter(x => all.includes(x)))
  if (set.has(id)) set.delete(id); else if (all.includes(id)) set.add(id)
  return all.filter(x => set.has(x))
}

// ------------------------------------------------------------------------------ the body --

export const SEXES = ['female', 'male']
export const BODY_LIMITS = { age: [16, 90], heightCm: [130, 220], weightKg: [35, 250] }
export const BODY_STEP = { age: 1, heightCm: 1, weightKg: 0.5 }
export const DEFAULT_BODY = { sex: null, age: 35, heightCm: 170, weightKg: 75 }

/** One body figure brought into its range; anything that is not a number is the default. */
export function clampBody(field, value) {
  const [lo, hi] = BODY_LIMITS[field]
  const n = Number(value)
  if (!Number.isFinite(n)) return DEFAULT_BODY[field]
  const step = BODY_STEP[field]
  return Math.min(hi, Math.max(lo, Math.round(n / step) * step))
}

/** A body as the screens hold it, from whatever was saved: every figure in range, sex known or null. */
export function cleanBody(b = {}) {
  return {
    sex: SEXES.includes(b?.sex) ? b.sex : null,
    age: clampBody('age', b?.age ?? DEFAULT_BODY.age),
    heightCm: clampBody('heightCm', b?.heightCm ?? DEFAULT_BODY.heightCm),
    weightKg: clampBody('weightKg', b?.weightKg ?? DEFAULT_BODY.weightKg),
  }
}

const KG_PER_LB = 0.45359237
/** A logged body weight in kg, whatever unit the profile is in. */
export const toKg = (w, unit) => (unit === 'lb' ? Number(w) * KG_PER_LB : Number(w))

// --------------------------------------------------------------------------- the blueprint --

// Resting energy by the Mifflin-St Jeor estimate. With no sex given, the mean of the two.
const SEX_TERM = { male: 5, female: -161 }
export function restingEnergy({ sex, age, heightCm, weightKg }) {
  const term = sex in SEX_TERM ? SEX_TERM[sex] : (SEX_TERM.male + SEX_TERM.female) / 2
  return 10 * weightKg + 6.25 * heightCm - 5 * age + term
}

/** What a week of training multiplies resting energy by: an ordinary day plus the sessions. */
export function activityFactor(daysPerWeek) {
  const d = Math.min(7, Math.max(0, Math.round(Number(daysPerWeek) || 0)))
  return d <= 1 ? 1.3 : d <= 3 ? 1.45 : d <= 5 ? 1.55 : 1.7
}

// How the goal moves the daily figure off maintenance.
export const GOAL_ADJUST = { fatloss: -0.18, muscle: 0.08, strength: 0.04, general: 0, endurance: 0 }
// The figure never goes under these, whatever the arithmetic says.
export const KCAL_FLOOR = { female: 1200, male: 1500 }
export const kcalFloor = sex => KCAL_FLOOR[sex] || (KCAL_FLOOR.female + KCAL_FLOOR.male) / 2

export const PROTEIN_PER_KG = 2.0
const FAT_SHARE = 0.27

/** Calories of a protein / carbs / fat split, at 4 / 4 / 9 per gram. */
export const macroKcal = ({ protein_g, carbs_g, fat_g }) => 4 * protein_g + 4 * carbs_g + 9 * fat_g

/**
 * The daily blueprint from the body and the plan answers. Protein is 2.0 g per kg (never more
 * than 40% of the day), fat about 27% of the day, carbs take the rest; the calorie figure is then
 * the sum of the three at 4 / 4 / 9, so the grams and the calories always agree exactly.
 */
export function computeBlueprint({ sex = null, age, heightCm, weightKg, goal = 'general', daysPerWeek = 3 } = {}) {
  const body = cleanBody({ sex, age, heightCm, weightKg })
  const bmr = restingEnergy(body)
  const tdee = bmr * activityFactor(daysPerWeek)
  const floor = kcalFloor(body.sex)
  const aim = Math.max(floor, Math.round(tdee * (1 + (GOAL_ADJUST[goal] ?? 0))))
  const protein_g = Math.min(Math.round(PROTEIN_PER_KG * body.weightKg), Math.floor((aim * 0.4) / 4))
  const fat_g = Math.round((aim * FAT_SHARE) / 9)
  const carbs_g = Math.max(0, Math.round((aim - 4 * protein_g - 9 * fat_g) / 4))
  const split = { protein_g, carbs_g, fat_g }
  return { kcal: macroKcal(split), ...split, bmr: Math.round(bmr), tdee: Math.round(tdee), floor }
}

export const BLUEPRINT_STEP = { kcal: 40, protein_g: 5, carbs_g: 5, fat_g: 1 }

/**
 * One tap on a blueprint stepper. A macro moves by its step and the calories follow; the calorie
 * figure moves in steps of 40, taken from or given to carbs (10 g), so nothing ever drifts apart.
 * A change that would empty a macro, or take the day under its floor, is not made.
 */
export function adjustBlueprint(bp, field, direction) {
  const dir = direction < 0 ? -1 : 1
  const next = { protein_g: bp.protein_g, carbs_g: bp.carbs_g, fat_g: bp.fat_g }
  if (field === 'kcal') next.carbs_g += dir * (BLUEPRINT_STEP.kcal / 4)
  else if (field in next) next[field] += dir * BLUEPRINT_STEP[field]
  else return bp
  if (next.protein_g < 0 || next.carbs_g < 0 || next.fat_g < 0) return bp
  const kcal = macroKcal(next)
  if (dir < 0 && kcal < (bp.floor ?? 0)) return bp
  return { ...bp, ...next, kcal }
}

/** A saved blueprint read back: whole grams, and calories that are their sum. Junk is null. */
export function cleanTargets(tg) {
  if (!tg || typeof tg !== 'object') return null
  const g = k => Math.round(Number(tg[k]))
  const split = { protein_g: g('protein_g'), carbs_g: g('carbs_g'), fat_g: g('fat_g') }
  if (Object.values(split).some(v => !Number.isFinite(v) || v < 0)) return null
  return { kcal: macroKcal(split), ...split }
}

// --------------------------------------------------------------- adding back training burn --

export const BURN_BACK = [false, 'half', 'full']
// Strength training above rest, in kcal per kg per hour (a moderate session).
const TRAIN_NET_KCAL = 4

/** What a session of this length burns above rest for this body, to the nearest 10 kcal. */
export function sessionBurn({ weightKg, sessionMin }) {
  const kcal = TRAIN_NET_KCAL * clampBody('weightKg', weightKg) * (Math.max(0, Number(sessionMin) || 0) / 60)
  return Math.round(kcal / 10) * 10
}

/** The three choices side by side: what a training day's target becomes with none, half or all of it added back. */
export function burnBackOptions({ kcal, weightKg, sessionMin }) {
  const burn = sessionBurn({ weightKg, sessionMin })
  return BURN_BACK.map(id => {
    const add = id === 'full' ? burn : id === 'half' ? Math.round(burn / 20) * 10 : 0
    return { id, add, kcal: kcal + add }
  })
}

/** A saved choice read back: an older true is "full", anything else unknown is off. */
export const cleanBurnBack = v => (v === true ? 'full' : BURN_BACK.includes(v) ? v : false)

// ------------------------------------------------------------------ the two sample try-outs --

// Hidden cooking fat: what a photo cannot see. One tap adds a measured spoonful.
export const HIDDEN_FAT_CHIPS = [
  { id: 'oil', kcal: 119, protein_g: 0, carbs_g: 0, fat_g: 13.5 },
  { id: 'butter', kcal: 102, protein_g: 0.1, carbs_g: 0, fat_g: 11.5 },
  { id: 'sauce', kcal: 90, protein_g: 0.6, carbs_g: 4, fat_g: 8 },
]

// A sample plate, ingredient by ingredient. Its total is the sum of the rows, nothing else.
export const SAMPLE_MEAL = [
  { id: 'chicken', grams: 150, kcal: 221, protein_g: 44, carbs_g: 0, fat_g: 5 },
  { id: 'quinoa', grams: 150, kcal: 179, protein_g: 6, carbs_g: 32, fat_g: 3 },
  { id: 'greens', grams: 150, kcal: 69, protein_g: 5, carbs_g: 10, fat_g: 1 },
  { id: 'avocado', grams: 60, kcal: 105, protein_g: 1, carbs_g: 5, fat_g: 9 },
]

const r1 = v => Math.round(v * 10) / 10

/** A meal's totals: the exact sum of its rows and of every chip switched on. */
export function mealTotals(rows, chipIds = []) {
  const on = HIDDEN_FAT_CHIPS.filter(c => chipIds.includes(c.id))
  const sum = k => r1([...rows, ...on].reduce((a, x) => a + x[k], 0))
  return { kcal: sum('kcal'), protein_g: sum('protein_g'), carbs_g: sum('carbs_g'), fat_g: sum('fat_g') }
}

// A sample session and what a 20 minute hotel gym does to it.
export const SAMPLE_SESSION = [
  { id: 'bench', sets: 4, reps: 8 },
  { id: 'row', sets: 4, reps: 10 },
  { id: 'squat', sets: 3, reps: 8 },
  { id: 'press', sets: 3, reps: 10 },
]
export const HOTEL_SWAPS = { bench: 'inclineDb', row: 'oneArmDb' }
export const HOTEL_MINUTES = 20
export const HOTEL_KEEP = 3

/**
 * The sample session fitted to a hotel gym: barbell and cable moves become their dumbbell
 * counterparts, and the list is cut to what twenty minutes hold. `diff` names each change, and
 * the session handed in is untouched, so Undo is simply the original.
 */
export function hotelSwap(session = SAMPLE_SESSION) {
  const diff = []
  const swapped = session.map(ex => {
    const to = HOTEL_SWAPS[ex.id]
    if (!to) return { ...ex }
    diff.push({ kind: 'swap', from: ex.id, to })
    return { ...ex, id: to }
  })
  const kept = swapped.slice(0, HOTEL_KEEP).map(ex => ({ ...ex, sets: Math.min(ex.sets, 3) }))
  for (const ex of swapped.slice(HOTEL_KEEP)) diff.push({ kind: 'drop', from: ex.id })
  return { session: kept, diff, minutes: HOTEL_MINUTES }
}

// --------------------------------------------------------------------------- the calibration --

export const CALIBRATION_MS = 3200
export const CHECKPOINTS = ['energy', 'sessions', 'fat', 'shields']

/** How many of the four checkpoints are ticked at this point of the loader (0 to 1). */
export function checkpointsDone(progress) {
  const p = Math.min(1, Math.max(0, Number(progress) || 0))
  return Math.min(CHECKPOINTS.length, Math.floor(p * CHECKPOINTS.length + 1e-9))
}

// ---------------------------------------------------------------------------- the commitment --

export const HOLD_MS = 1000

/**
 * A press held for `elapsedMs`: how full the ring is, how strong the buzz (0.25 rising to 1.0),
 * and whether the second is up.
 */
export function holdState(elapsedMs, holdMs = HOLD_MS) {
  const progress = Math.min(1, Math.max(0, elapsedMs / holdMs))
  return { progress, intensity: 0.25 + 0.75 * progress, done: progress >= 1 }
}

/** The length of one buzz for an intensity: a web page can only make a buzz longer, not harder. */
export const pulseMs = intensity => Math.round(8 + 32 * Math.min(1, Math.max(0, intensity)))

// ------------------------------------------------------------------------------- the trial --

/**
 * The trial to describe, or null when there is none: only a whole number of days above zero
 * counts, so a missing setting never promises one. The reminder is the day before it ends.
 */
export function trialPlan(trialDays) {
  const days = Math.floor(Number(trialDays))
  if (!Number.isFinite(days) || days < 1) return null
  return { days, reminderDay: Math.max(1, days - 1) }
}

// ------------------------------------------------------------------------- which onboarding --

/**
 * Whether a member gets the twelve-screen onboarding or the questionnaire as it was. On in the
 * PTD builds and on the member site; a server can say either way with `config.ptd.onboarding`
 * ('v2' or 'v1'), which wins. Everything else, a self-hosted instance included, keeps the
 * questionnaire.
 */
export function onboardingV2(config, { ptdBuild = false, hostname = '' } = {}) {
  const said = config?.ptd?.onboarding
  if (said === 'v2') return true
  if (said === 'v1') return false
  return ptdBuild || hostname === 'ptdcoach.ai'
}

// ------------------------------------------------------------------------------- the name --

/** A first name as the screens use it: the first word, trimmed, at most 24 characters. */
export function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0].slice(0, 24)
}

// The intake's own step names from before v2, for a draft saved by an older version.
// and the grouped screens v2 first shipped with, for a draft saved before each question had its own.
const LEGACY_STEP = { length: ['tier', 'tiers'], equipment: ['equip', 'tiers'], tiers: ['tier'], guardrails: ['obstacles'], food: ['diet'] }
/** Where a saved draft's step is in today's list: itself, its successor, or -1. */
export function stepIndex(steps, key) {
  const at = steps.indexOf(key)
  if (at >= 0) return at
  for (const next of LEGACY_STEP[key] || []) if (steps.includes(next)) return steps.indexOf(next)
  return -1
}

// -------------------------------------------------------------------------------- the food --

// What the member eats, the foods they like and how they want to be reminded to log: asked once
// in the onboarding, for the meal feedback and the meal reminders. Fixed lists, so a saved answer
// is always one the app knows. No reminder time is preset: the member picks their own.
export const DIETS = ['none', 'vegetarian', 'vegan', 'pescatarian', 'keto', 'halal']
export const ALLERGIES = ['gluten', 'dairy', 'nuts', 'eggs', 'shellfish', 'soy']
export const LIKED_FOODS = ['chicken', 'beef', 'lamb', 'fish', 'eggs', 'rice', 'bread', 'pasta', 'potatoes', 'oats', 'hummus', 'lentils', 'yoghurt', 'cheese', 'salad', 'fruit', 'nuts', 'dates']
export const REMINDER_MODES = ['meals', 'daily', 'off']
export const MEALS = ['breakfast', 'lunch', 'dinner']
// A liked food that a diet or an allergy rules out is not offered, and falls out of a saved list.
const DIET_OUT = {
  vegetarian: ['chicken', 'beef', 'lamb', 'fish'],
  vegan: ['chicken', 'beef', 'lamb', 'fish', 'eggs', 'yoghurt', 'cheese'],
  pescatarian: ['chicken', 'beef', 'lamb'],
}
const ALLERGY_OUT = { gluten: ['bread', 'pasta'], dairy: ['yoghurt', 'cheese'], nuts: ['nuts'], eggs: ['eggs'] }

/** The liked foods that fit a diet and a list of allergies, in the list's own order. */
export function likedChoices(diet, allergies = []) {
  const out = new Set([...(DIET_OUT[diet] || []), ...(Array.isArray(allergies) ? allergies : []).flatMap(a => ALLERGY_OUT[a] || [])])
  return LIKED_FOODS.filter(f => !out.has(f))
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/
/** The reminder times the member set: { breakfast, lunch, dinner, daily }, each 'HH:MM'. Anything else is left out. */
export function cleanMealTimes(v) {
  const out = {}
  if (v && typeof v === 'object' && !Array.isArray(v)) for (const k of [...MEALS, 'daily']) if (typeof v[k] === 'string' && HHMM.test(v[k])) out[k] = v[k]
  return out
}

/**
 * What the meal feedback is told about the member's food: the saved diet, allergies and liked
 * foods in plain words, or null when none was given. "No specific diet" is the same as no answer.
 */
export function foodContext(S = {}) {
  const diet = DIETS.includes(S.ptdDiet) && S.ptdDiet !== 'none' ? S.ptdDiet : null
  const allergies = ALLERGIES.filter(a => (Array.isArray(S.ptdAllergies) ? S.ptdAllergies : []).includes(a))
  const likes = likedChoices(diet, allergies).filter(f => (Array.isArray(S.ptdLikedFoods) ? S.ptdLikedFoods : []).includes(f))
  const out = { ...(diet ? { diet } : {}), ...(allergies.length ? { allergies } : {}), ...(likes.length ? { likes } : {}) }
  return Object.keys(out).length ? out : null
}

// ------------------------------------------------------------------ the member's own settings --

// What the screens hold (left) and where it is saved in the profile (right). All of it is the
// member's own settings; none of it is part of the intake profile the Coach is sent.
export const V2_KEYS = {
  coach: 'ptdCoach', coachGender: 'ptdCoachGender', name: 'ptdName', sex: 'ptdSex', age: 'ptdAge', heightCm: 'ptdHeightCm', weightKg: 'ptdWeightKg',
  tier: 'ptdTier', focus: 'ptdFocus', equip: 'ptdEquip', obstacles: 'ptdObstacles', rollover: 'ptdRollover',
  burnBack: 'ptdBurnBack', targets: 'ptdTargets', commitAt: 'ptdCommitAt',
  diet: 'ptdDiet', allergies: 'ptdAllergies', likes: 'ptdLikedFoods', reminderMode: 'ptdReminderMode', mealTimes: 'ptdMealTimes',
}

/** Writes a patch of screen values into the profile under their `ptd…` keys. Unknown keys are left out. */
export function applyV2(s, patch) {
  for (const [k, v] of Object.entries(patch || {})) if (V2_KEYS[k]) s[V2_KEYS[k]] = v
  return s
}

/**
 * The screens' starting values from a profile: what was saved, made safe, and for what never
 * was, the best first guess (the account's first name, the last weigh-in, the intake's session
 * length and equipment).
 */
export function readV2(S = {}, { userName = '', lastWeightKg = null, sessionMin = null, equipment = null, coachIds = [] } = {}) {
  const body = cleanBody({ sex: S.ptdSex, age: S.ptdAge, heightCm: S.ptdHeightCm, weightKg: lastWeightKg ?? S.ptdWeightKg })
  const diet = DIETS.includes(S.ptdDiet) ? S.ptdDiet : null
  const allergies = ALLERGIES.filter(a => (Array.isArray(S.ptdAllergies) ? S.ptdAllergies : []).includes(a))
  return {
    diet,
    allergies,
    likes: likedChoices(diet, allergies).filter(f => (Array.isArray(S.ptdLikedFoods) ? S.ptdLikedFoods : []).includes(f)),
    reminderMode: REMINDER_MODES.includes(S.ptdReminderMode) ? S.ptdReminderMode : null,
    mealTimes: cleanMealTimes(S.ptdMealTimes),
    coach: coachIds.includes(S.ptdCoach) ? S.ptdCoach : null,
    name: firstName(S.ptdName ?? userName),
    ...body,
    tier: isTier(S.ptdTier) ? S.ptdTier : nearestTier(sessionMin ?? DEFAULT_TIER),
    focus: FOCUS_ZONES.filter(z => (Array.isArray(S.ptdFocus) ? S.ptdFocus : []).includes(z)),
    equip: S.ptdEquip in EQUIP_PRESETS ? S.ptdEquip : presetOf(equipment) || DEFAULT_EQUIP,
    obstacles: OBSTACLES.filter(o => (Array.isArray(S.ptdObstacles) ? S.ptdObstacles : []).includes(o)),
    rollover: S.ptdRollover === true,
    burnBack: cleanBurnBack(S.ptdBurnBack),
    targets: cleanTargets(S.ptdTargets),
    commitAt: Number.isFinite(S.ptdCommitAt) ? S.ptdCommitAt : null,
  }
}
