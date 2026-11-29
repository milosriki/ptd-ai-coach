import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from '../coach/core/payload.js';
import { runPipeline } from '../coach/core/pipeline.js';
import { equipmentAllows, librarySlice, swapSlice } from '../coach/core/library.js';
import { builtinIndex, compactEntry } from '../coach/core/routine-library.js';
import { validatePlan } from '../coach/core/validate.js';

const floor = ['body weight'];
const gym = [...floor, 'barbell', 'dumbbell', 'bench'];
const wrongFloor = ['0489', '1399', '0651', '0251', '0815', '3381', '3387', '0677'];
const row = id => JSON.parse(readFileSync(new URL('../../catalogue/exercises/' + id + '.json', import.meta.url)));
const plan = (id, subs = []) => ({ coach_contract: 1, routines: [{ name: 'Day one', ex: [{ id, sets: 2, reps: 8, subs }] }] });
const state = equipment => ({ routines: [], workouts: [], coach: { profile: { equipment, goal: 'general' } } });
const create = S => build(S, { kind: 'create', handle: 'h'.repeat(16) });

test('a real no-kit intake filters history, custom lifts, workout backups and drawing aliases', () => {
  assert.match(row('0489').instructions.join(' '), /hyperextension bench/i);
  assert.match(row('1399').instructions.join(' '), /bench or chair/i);
  assert.match(row('0651').instructions.join(' '), /pull-up bar/i);
  assert.match(row('0251').instructions.join(' '), /parallel bars/i);
  const S = state(floor);
  S.customEx = [{ id: 'cx1', n: 'Bench step up' }];
  S.routines = [{ id: 'before', name: 'Old gym', ex: wrongFloor.map(id => ({ id })) }];
  const payload = create(S);
  assert.ok(payload.library.length >= 40);
  for (const id of wrongFloor) {
    assert.ok(!payload.library.some(e => e.id === id), id);
    assert.equal(validatePlan(plan(id), { equipment: floor, offered: new Set([id]) }).ok, false, id);
  }
  for (const [alias, canonical] of [['2531', '0489'], ['2546', '1399'], ['3599', '0251']]) {
    assert.equal(row(alias).variantOf, canonical);
    assert.ok(!payload.library.some(e => e.id === alias));
    assert.equal(validatePlan(plan(alias), { equipment: floor }).ok, false);
  }
  assert.ok(!payload.library.some(e => e.custom));
  const invented = { ...plan('cx1'), customEx: [{ id: 'cx1', n: 'Bench step up' }] };
  assert.equal(validatePlan(invented, { equipment: floor, customIds: ['cx1'] }).ok, false);
  const valid = validatePlan(plan('0662', ['1399', '0489', '2398']), { equipment: floor });
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.bundle.routines[0].ex[0].subs, ['2398']);
  assert.ok(swapSlice(S, floor, '0662', { keep: wrongFloor }).every(e => equipmentAllows(floor, e.id)));
  for (const name of ['home-bw', 'hotel']) {
    const starter = builtinIndex().find(e => e.id === 'starter/' + name);
    assert.ok(starter.sessions.every(s => s.exercises.every(e => equipmentAllows(floor, e.id))));
  }
});

test('a gym with a flat bench has ordinary bench work but does not imply bars or a Roman chair', () => {
  for (const [id, extra] of [['0489', 'hyperextension bench'], ['0251', 'dip bars'], ['0651', 'pull-up bar']]) {
    assert.equal(equipmentAllows(gym, id), false, id);
    assert.equal(equipmentAllows([...gym, extra], id), true, id);
    assert.equal(equipmentAllows([], id), true, id);
  }
  assert.equal(equipmentAllows(gym, '1399'), true);
  assert.equal(equipmentAllows(['chair'], '1399'), true);
  assert.equal(equipmentAllows(gym, '0025'), true);
  assert.equal(equipmentAllows(['dumbbell'], '0025'), false);
  assert.equal(equipmentAllows(['body weight', 'pull-up bar'], '0499'), true);
  assert.equal(equipmentAllows(gym, '0499'), false);
});

test('explicit no-kit notes and a chat floor request constrain the actual model repair round', async () => {
  const S = state([]);
  S.coach.profile.notes = 'I train at home with floor space only. I have no equipment.';
  assert.deepEqual(create(S).coachProfile.equipment, floor);
  assert.equal(librarySlice({}, ['floor-only']).length, librarySlice({}, floor).length);
  const community = { ...compactEntry(builtinIndex()[4]), sessions: [{ name: 'A', ex: ['0489'] }] };
  const chat = build(state(gym), { handle: 'h'.repeat(16), kind: 'ask', note: 'Floor only', routines: [community] });
  assert.deepEqual(chat.workoutEquipment, floor);
  assert.ok(!chat.routineLibrary);
  let attempts = 0;
  const adapter = { spawns: false, invoke: async () => ({ code: 0, text: JSON.stringify(plan(++attempts === 1 ? '0489' : '4939')) }) };
  const result = await runPipeline({ kind: 'create', payload: create(S), adapter, cfg: {} });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(attempts, 2);
  assert.equal(result.result.bundle.routines[0].ex[0].id, '4939');
});
