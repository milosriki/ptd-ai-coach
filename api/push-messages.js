import { NUDGE_COPY } from './nudge-copy.js';
import { lineIndex } from './nudge.js';

const COPY = {
  en: {
    restTitle: 'Rest over 💪',
    restBody: 'Time for your next set.',
    testBody: 'Test notification ✅ This is what alerts look like.',
    dayFallbackTitle: 'Workout planned today',
    dayRoutineSuffix: 'today',
    dayBody: "It's on your plan. Let's go 💪",
  },
  'pt-BR': {
    restTitle: 'Descanso terminado 💪',
    restBody: 'Hora da próxima série.',
    testBody: 'Notificação de teste ✅ É assim que os alertas aparecem.',
    dayFallbackTitle: 'Treino planejado para hoje',
    dayRoutineSuffix: 'hoje',
    dayBody: 'Está no seu plano. Bora treinar 💪',
  },
  id: {
    restTitle: 'Istirahat selesai 💪',
    restBody: 'Saatnya set berikutnya.',
    testBody: 'Notifikasi uji coba ✅ Begini tampilan notifikasinya.',
    dayFallbackTitle: 'Jadwal latihan hari ini',
    dayRoutineSuffix: 'hari ini',
    dayBody: 'Sudah ada di jadwalmu. Ayo mulai latihan 💪',
  },
  cs: {
    restTitle: 'Pauza skončila 💪',
    restBody: 'Čas na další sérii.',
    testBody: 'Testovací oznámení ✅ Takhle vypadají upozornění.',
    dayFallbackTitle: 'Dnes máš v plánu trénink',
    dayRoutineSuffix: 'dnes',
    dayBody: 'Je to v plánu. Jdeme na to 💪',
  },
};

const copyFor = lang => COPY[lang] || COPY.en;

// A routine's `emoji` field held a literal emoji until the glyph redesign; since then it holds
// an icon key ('dumbbell', 'figureRun') that the app renders as an SVG. A push notification has
// no SVG to render, so an unmapped key reaches the phone as its own name — "dumbbell Push
// today". Keys are ASCII and emoji are not, so anything ASCII is looked up here (falling back
// rather than printing a word), and anything else is already an emoji and passes through.
// Mirrors frontend/src/lib/glyphs.js: GLYPHS is the full set the picker offers.
const DEFAULT_EMOJI = '🏋️';
const GLYPH_EMOJI = {
  figureStrength: '🏋️', arm: '💪', abs: '💥', legs: '🦵', pullup: '🧗',
  dumbbell: '🏋️', barbell: '🏋️', kettlebell: '🏋️', plate: '🏋️', machine: '🏋️',
  figureRun: '🏃', bike: '🚴', swim: '🏊', boxing: '🥊', timer: '⏱️',
  stretch: '🤸', moon: '🌙', heart: '❤️', flame: '🔥', bolt: '⚡',
};

export function routineEmoji(value) {
  if (!value) return DEFAULT_EMOJI;
  if (!/^[A-Za-z]+$/.test(value)) return value;
  return GLYPH_EMOJI[value] || DEFAULT_EMOJI;
}

/** The end of a rest. `next` is the set waiting ("Bench press, 80 kg × 8"), already in the
 *  person's language from the app; without one the body says it in general words. */
export function restTimerPush(lang, next = null) {
  const copy = copyFor(lang);
  const line = cleanNext(next);
  return { title: copy.restTitle, body: line || copy.restBody, tag: 'rest-timer' };
}
// What a client may put in the body: one line of plain text, at most 120 characters.
export const cleanNext = v => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) : '');

// The app's name in a push, as the frontend's t() shows it (lib/i18n-core.js ptdBrandText).
// Read per call; globalThis.process because the phone build imports this file too.
const appName = () => (/^(1|true|yes|on)$/i.test(String(globalThis.process?.env?.PTD_COACH_MODE || '')) ? 'PTD AI Coach' : 'openGym');

export function testPush(lang) {
  return { title: appName(), body: copyFor(lang).testBody, tag: 'test' };
}

export function dayReminderPush(lang, routine) {
  const copy = copyFor(lang);
  return {
    title: routine
      ? `${routineEmoji(routine.emoji)} ${routine.name} ${copy.dayRoutineSuffix}`
      : copy.dayFallbackTitle,
    body: copy.dayBody,
    tag: 'day-reminder',
  };
}

// The meal reminders and the evening streak save (meal-reminder.js). English for every language
// so far: the lines are not in the frontend packs yet, and a line in the wrong language is worse
// than one in English. Plain words, nothing that judges the day, no health claims, and no person
// promised on the other end: the push is from the app.
const MEAL_COPY = {
  breakfast: { title: 'Breakfast', body: 'Morning, {name}. A photo of breakfast takes a few seconds.' },
  lunch: { title: 'Lunch', body: 'Lunch time, {name}. One photo and it is logged.' },
  dinner: { title: 'Dinner', body: 'Dinner time, {name}. A photo of your plate and you are done.' },
  daily: { title: 'Meal log', body: 'One photo of a meal today, {name}. It takes a few seconds.' },
  evening: { title: 'Day {n}', body: 'One meal to log and day {n} is safe.' },
  // a streak with nothing behind it has no day worth naming
  eveningFirst: { title: 'Meal log', body: 'One meal to log and today counts.' },
};
/**
 * The push for a meal reminder (`kind`: breakfast | lunch | dinner | daily) or the evening save
 * (`kind`: evening). `name` is the member's name, of which the first word is used; `day` the
 * streak day the evening save names (meal-reminder.js streakDay). One tag for all of them: they
 * ask for the same thing, so a newer one replaces the older instead of stacking up.
 */
export function mealReminderPush(lang, kind, { name = '', day = 0 } = {}) {
  const numbered = Number.isInteger(day) && day >= 2;
  const copy = kind === 'evening' ? MEAL_COPY[numbered ? 'evening' : 'eveningFirst'] : MEAL_COPY[kind] || MEAL_COPY.daily;
  // An account that never gave a name can carry its email in that place: not a greeting.
  const first = cleanNext(name).split(' ').filter(w => !w.includes('@'))[0]?.slice(0, 24) || '';
  // without a name the line reads on without one: "Morning. A photo of breakfast …"
  const fill = s => s.replace('{n}', () => day).replace(', {name}', () => (first ? ', ' + first : ''));
  return { title: fill(copy.title), body: fill(copy.body), tag: 'meal' };
}

// The comeback note (comeback.js): one push after a few quiet days. English for every language,
// as the meal reminders above. It welcomes the member back and asks for one small thing; it does
// not count the days missed or say anything about them.
const COMEBACK_COPY = {
  title: 'Good to see you, {name}',
  body: 'Nothing to catch up on. One short session and one meal photo is all today needs.',
};
/** The comeback note. `name` is the member's name, of which the first word is used, as above. */
export function comebackPush(lang, { name = '' } = {}) {
  // an email in the name's place is not a greeting; without a name the title ends at "you"
  const first = cleanNext(name).split(' ').filter(w => !w.includes('@'))[0]?.slice(0, 24) || '';
  return { title: COMEBACK_COPY.title.replace(', {name}', () => (first ? ', ' + first : '')), body: COMEBACK_COPY.body, tag: 'comeback' };
}

// The missed-workout nudge (nudge.js). Its copy is translated in the frontend packs and generated
// into nudge-copy.js, so every language the app speaks has it — unlike the strings above, which
// predate that and fall back to English. de-CH is de with ß written ss, as in the frontend
// (lib/i18n-core.js DERIVED_LOCALES).
const nudgeCopyFor = lang => {
  if (lang === 'de-CH') {
    const ch = s => s.replace(/ß/g, 'ss');
    return Object.fromEntries(Object.entries(NUDGE_COPY.de).map(([k, c]) => [k, { title: ch(c.title), lines: c.lines.map(ch) }]));
  }
  return NUDGE_COPY[lang] || NUDGE_COPY.en;
};
export function nudgePush(lang, tone, routine, iso) {
  const copy = nudgeCopyFor(lang)[NUDGE_COPY.en[tone] ? tone : 'friendly'];
  const line = copy.lines[lineIndex(iso, copy.lines.length)];
  const name = routine?.name || appName();
  return { title: copy.title, body: line.replace('{0}', () => name), tag: 'nudge' };
}
