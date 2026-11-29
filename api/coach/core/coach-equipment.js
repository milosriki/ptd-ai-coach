// The catalogue's primary equipment is the resistance used. A "body weight" entry may
// still require a station. Only positively reviewed catalogue movements belong in a
// floor-only workout. Drawing aliases are not exercises and do not enter the library.
import { ACCESSORIES, accessoriesOf } from './accessories.js';

export const COACH_ACCESSORIES = [...ACCESSORIES, 'parallel bars', 'hyperextension bench', 'gymnastic rings', 'chair', 'sturdy table'];

const floorIds = new Set([
  // Squats, lunges, hip hinges, bridges and calves.
  '0726', '0781', '1197', '1460', '1685', '2471', '2972', '3018', '3470', '3561', '3948', '4051', '5555', '6551',
  // Pressing, knees-down regressions and triceps work performed on the floor.
  '0134', '0283', '0662', '2398', '2921', '4060', '4364', '5110', '5130',
  // Back and shoulder work without anchoring the feet or gripping a fixture.
  '2394', '2844', '3404', '3405', '3436', '3827', '4939', '5042', '5043', '5044', '5822', '6019', '10045',
  // Trunk stability and conditioning.
  '0001', '0276', '0459', '0463', '0630', '0715', '0867', '0872', '1160', '1241', '1243', '1471',
  '3094', '3141', '3360', '3361', '6211', '7839', '9002', '10046'
]);

// Additional supports verified against the numbered catalogue instructions. Several
// names are ambiguous ("triceps dips floor" 0815 needs a chair, 5110 does not).
const supports = new Map();
for (const [required, ids] of [
  ['hyperextension bench', ['0488', '0489', '1170', '1171', '1465', '1860', '3329', '5813']],
  ['parallel bars', ['0251', '0672', '0709', '0826', '1442', '1989', '2363', '2462', '3288', '3289', '3623',
    '4043', '4176', '4775', '5477', '6910', '7415', '7554', '8143']],
  ['gymnastic rings', ['0677']],
  ['sturdy table', ['3381', '3382', '8274']],
  ['bench', ['0812', '0813', '1753', '2346', '3012', '4352', '4360']],
  ['bench or chair', ['0129', '0639', '0814', '0815', '1399', '3287', '3443']],
  ['chair', ['3387']]
]) {
  for (const id of ids) supports.set(id, required);
}

const NO_KIT = new Set(['body weight', 'bodyweight', 'bodyweight only', 'body weight only', 'no equipment',
  'without equipment', 'none', 'no kit', 'floor only', 'floor space only']);
// Only an explicit floor/no-kit statement supplies a missing equipment answer. A location
// alone (for example, "at home") leaves the saved inventory authoritative.
export function statesFloorOnly(note) {
  const text = String(note || '').toLowerCase();
  if (/\b(?:except|apart from|other than|besides|not only|not limited to)\b/.test(text)) return false;
  return /\b(?:floor(?: space)?[- ]only|body[- ]?weight[- ]only|only (?:my )?body[- ]?weight|(?:i have|i own|i use|i train with) no equipment|no equipment[.!?]?$)\b/.test(text);
}

const aliases = new Map([
  ['flat bench', 'bench'], ['pull up bar', 'pull-up bar'], ['pullup bar', 'pull-up bar'], ['pull-up station', 'pull-up bar'],
  ['dip bars', 'parallel bars'], ['dip station', 'parallel bars'], ['roman chair', 'hyperextension bench'],
  ['back extension bench', 'hyperextension bench'], ['rings', 'gymnastic rings'], ['table', 'sturdy table']
]);

export function coachInventory(equipment) {
  const items = new Set();
  for (const raw of equipment || []) {
    const key = String(raw).trim().toLowerCase().replace(/[- ]only$/, ' only').replace(/^body-weight/, 'body weight');
    if (key) items.add(NO_KIT.has(key) ? 'body weight' : aliases.get(key) || key);
  }
  if (items.size === 1 && ['full gym', 'everything', 'all equipment'].some(key => items.has(key))) return new Set();
  if (items.has('adjustable bench')) items.add('bench');
  return items;
}

export function floorOnly(items) {
  return items.size === 1 && items.has('body weight');
}

export function supportsAvailable(items, exercise) {
  if (!items.size) return true;
  if (floorOnly(items)) return !!exercise && exercise.eq === 'body weight' && floorIds.has(exercise.id);
  if (!exercise) return true;
  const required = supports.get(exercise.id);
  if (required === 'bench or chair') return items.has('bench') || items.has('chair');
  if (required) return items.has(required);
  return accessoriesOf(exercise).every(a => items.has(a));
}
