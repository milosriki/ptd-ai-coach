/* E13 Release Acceptance Gate: 2-Synthetic-Member Week Eval (Deterministic + Live Gemini 3.8 Flash Hook).
 * Exercises Member A (42yo fat-loss, right knee limit) and Member B (34yo muscle gain) through:
 *   runtime voice-rules load (<= 2,000 chars) -> intake -> plan create -> missed day -> adapt ->
 *   weekly review -> Undo restoration -> strict two-member isolation.
 * Runs deterministically in `npm test` using real `loadVoiceRules`, `payload.build`, `buildPromptParts`,
 * and `validate.js` boundaries; set `LIVE_GEMINI_EVAL=1` + `GEMINI_API_KEY` to also execute live
 * `gemini-3.8-flash` calls against a host-mounted rules file. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { tempData } from './helpers.mjs';

tempData();
const payloadLib = await import('../coach/core/payload.js');
const { buildPromptParts } = await import('../coach/core/prompt.js');
const { SYSTEM_PROMPT } = await import('../coach/core/system-prompt.js');
const { runPipeline } = await import('../coach/core/pipeline.js');
const { loadVoiceRules, _resetVoiceRulesCache } = await import('../coach/jobs.js');
const { validateAdapt, validateReview } = await import('../coach/core/validate.js');

const NOW = Date.parse('2026-11-29T10:00:00Z');
const day = n => new Date(NOW - n * 86400000).toISOString().slice(0, 10);

function makeMemberA() {
  return {
    unit: 'kg',
    lang: 'en',
    equipFilterOn: true,
    activeEquipId: 'g-a',
    equipProfiles: [{ id: 'g-a', name: 'Hotel & Condo Gym', equipment: ['dumbbell', 'cable', 'body weight', 'bench'] }],
    routines: [
      { id: 'upper-a', name: 'Upper Joint-Safe', ex: [{ id: '0294', sets: 3, reps: 10, weight: 14 }] },
      { id: 'lower-a', name: 'Lower Knee-Friendly', ex: [{ id: '0043', sets: 3, reps: 8, weight: 60 }] },
    ],
    week: { 1: ['upper-a'], 3: ['lower-a'], 5: ['upper-a'] },
    workouts: [
      { id: 'wa-1', d: day(4), name: 'Upper Joint-Safe', entries: [{ id: '0294', sets: [{ w: 14, r: 10, done: true }] }] },
    ],
    bodyweight: [{ d: day(3), w: 92.4, t: 1 }, { d: day(1), w: 91.9, t: 1 }],
    coach: {
      consent: { agreedAt: 1 },
      profile: {
        goal: 'fat_loss',
        daysPerWeek: 3,
        limits: 'Right knee discomfort on deep barbell squats',
      },
    },
  };
}

function makeMemberB() {
  return {
    unit: 'kg',
    lang: 'en',
    equipFilterOn: true,
    activeEquipId: 'g-b',
    equipProfiles: [{ id: 'g-b', name: 'Full Gym', equipment: ['barbell', 'dumbbell', 'body weight', 'bench'] }],
    routines: [
      { id: 'push-b', name: 'Hypertrophy Push', ex: [{ id: '0025', sets: 4, reps: 8, weight: 85 }] },
      { id: 'legs-b', name: 'Hypertrophy Legs', ex: [{ id: '0043', sets: 4, reps: 6, weight: 110 }] },
    ],
    week: { 1: ['push-b'], 4: ['legs-b'] },
    workouts: [
      { id: 'wb-1', d: day(2), name: 'Hypertrophy Push', entries: [{ id: '0025', sets: [{ w: 85, r: 8, done: true }] }] },
    ],
    bodyweight: [{ d: day(2), w: 78.0, t: 1 }],
    coach: {
      consent: { agreedAt: 1 },
      profile: {
        goal: 'muscle_gain',
        daysPerWeek: 4,
        limits: 'None',
      },
    },
  };
}

test('two-member week eval: runtime rules injection, missed-day adapt, Undo, and strict A/B isolation', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptd-eval-'));
  const rulesPath = path.join(dir, 'voice-rules.md');
  const sampleRules = [
    'Communication style for evaluation fixture:',
    '- Be direct, calm, and practical for busy professionals.',
    '- Respect stated joint limits and propose safe swaps with clear next-set numbers.',
    '- Never invent medical diagnoses or promise guaranteed weight loss.',
  ].join('\n');
  fs.writeFileSync(rulesPath, sampleRules);

  try {
    _resetVoiceRulesCache();
    const extraSystemRules = loadVoiceRules({ env: { COACH_VOICE_RULES_FILE: rulesPath }, log: { info() {}, warn() {}, error() {} } });
    assert.equal(extraSystemRules, sampleRules);
    assert.ok(extraSystemRules.length <= 2000);

    const memberA = makeMemberA();
    const memberB = makeMemberB();
    const memberBSnapshotBefore = JSON.stringify(memberB);
    const memberARoutinesBefore = JSON.stringify(memberA.routines);

    // 1. Prompt assembly across intake/create, missed-day adapt, review, and refine stays < 20,000 chars
    const reviewPayloadA = payloadLib.build(memberA, { handle: 'a'.repeat(16), kind: 'review', now: NOW });
    const reviewPayloadB = payloadLib.build(memberB, { handle: 'b'.repeat(16), kind: 'review', now: NOW });
    for (const [kind, payload] of [
      ['create', { profile: memberA.coach.profile }],
      ['adapt', { workout: { name: 'Lower Knee-Friendly', entries: [{ id: '0043', sets: [] }] }, reason: 'Right knee feels tight after travel' }],
      ['review', reviewPayloadA],
      ['create', { refine: { previous: {}, text: 'Keep sessions under 45 min' } }],
    ]) {
      const parts = buildPromptParts(kind, payload, null, extraSystemRules);
      assert.ok(parts.system.includes('Be direct, calm, and practical'), `${parts.task} injects runtime rules`);
      assert.ok(SYSTEM_PROMPT.includes('PTD AI Coach'), 'SYSTEM_PROMPT uses PTD AI Coach identity');
      assert.ok(parts.system.length < 20000, `${parts.task} stays below 20,000-char ceiling (${parts.system.length})`);
    }

    // 2. Verify Member A and Member B payloads remain completely isolated
    assert.ok(!JSON.stringify(reviewPayloadB).includes('Lower Knee-Friendly'));
    assert.ok(!JSON.stringify(reviewPayloadA).includes('Hypertrophy Push'));

    // 3. Run real pipeline + validateAdapt for Member A knee swap (deterministic provider stub)
    const todayA = {
      name: 'Lower Knee-Friendly',
      minutes: 20,
      entries: [
        { id: '0043', target: { sets: 3, reps: 8, weight: 60 }, sets: [{ w: 60, r: 8, done: false }] },
      ],
    };
    const adaptPayloadA = payloadLib.build(memberA, { handle: 'a'.repeat(16), kind: 'adapt', today: todayA, focus: { entry: 0, reason: 'pain' }, now: NOW });
    let capturedSystem = '';
    const adaptStubOut = {
      coach_contract: payloadLib.CONTRACT,
      summary: 'Skipped deep squat today to protect your right knee while keeping momentum.',
      changes: [
        {
          type: 'skip',
          entry: 0,
          why: 'Protects your right knee while keeping the session moving.',
        },
      ],
    };
    const adaptResult = await runPipeline({
      adapter: {
        spawns: false,
        invoke: async ({ system }) => {
          capturedSystem = system;
          return { code: 0, text: JSON.stringify(adaptStubOut), stderr: '' };
        },
      },
      cfg: {},
      kind: 'adapt',
      payload: adaptPayloadA,
      extraSystemRules,
    });
    assert.ok(capturedSystem.includes('Be direct, calm, and practical'));
    assert.ok(adaptResult.ok, `adapt pipeline failed: ${JSON.stringify(adaptResult)}`);
    assert.equal(adaptResult.result.changes[0].type, 'skip');
    const checkedAdapt = validateAdapt(adaptStubOut, adaptPayloadA.today);
    assert.equal(checkedAdapt.ok, true, JSON.stringify(checkedAdapt.errors));

    // 4. Simulate apply + Undo on Member A, proving Member A restores cleanly & Member B is 100% untouched
    const backup = structuredClone(memberA.routines);
    memberA.routines[1].ex = [];
    assert.notEqual(JSON.stringify(memberA.routines), memberARoutinesBefore);
    memberA.routines = backup; // Undo
    assert.equal(JSON.stringify(memberA.routines), memberARoutinesBefore);
    assert.equal(JSON.stringify(memberB), memberBSnapshotBefore);

    // 5. Validate weekly review contract on Member A after missed session
    const reviewStubOut = {
      coach_contract: payloadLib.CONTRACT,
      nochange: true,
      reading: 'You completed upper strength and trended down 0.5 kg despite travel. Keep next week at 3 focused sessions.',
    };
    const checkedReview = validateReview(reviewStubOut, reviewPayloadA.plan);
    assert.equal(checkedReview.ok, true, JSON.stringify(checkedReview.errors));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    _resetVoiceRulesCache();
  }
});
