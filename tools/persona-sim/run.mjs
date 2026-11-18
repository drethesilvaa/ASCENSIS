// Replays every persona's attempts through the real Ascensis engine and writes results.json.
// Usage: ENGINE=/path/to/engine/dist/index.js node tools/persona-sim/run.mjs [out.json]
// Build the engine first (pnpm engine:build); the dist folder must be current.
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PERSONAS } from './personas.mjs';
import { FINDINGS, STRENGTHS, FEATURES } from './findings.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const enginePath = process.env.ENGINE ?? resolve(here, '../../packages/engine/dist/index.js');
const E = await import(pathToFileURL(enginePath).href);
const out = process.argv[2] ?? resolve(here, 'results.json');

const NOW = '2026-11-18T23:30:00Z';
const YEAR = 2026;
const DAY = 86_400_000;
const when = (d, h) => new Date(Date.parse(NOW.slice(0, 10) + 'T00:00:00Z') - d * DAY + h * 3_600_000).toISOString();

// Mirrors the bounds in apps/api/src/modules/users/users.controller.ts (profile schema).
function apiGate(p) {
  const issues = [];
  if (YEAR - p.age < 1920) issues.push('birthYear below 1920');
  if (p.age < 13) issues.push('You must be at least 13 to use Ascensis.');
  if (p.ht < 90 || p.ht > 250) issues.push('height outside 90–250 cm');
  if (p.bw < 30 || p.bw > 300) issues.push('bodyweight outside 30–300 kg');
  return issues;
}

function replay(p) {
  const profile = { sex: p.sex, birthYear: YEAR - p.age, bodyweightKg: p.bw, heightCm: p.ht };
  const gate = apiGate(p);
  const result = { id: p.id, gate, attempts: [], assessments: [], missingExercises: [], xpTotal: 0, hydrationTargetMl: E.hydrationTargetMl(profile) };
  if (gate.length) return result;

  const records = [];
  const ordered = p.attempts.map((a, i) => ({ a, i })).sort((x, y) => Date.parse(when(y.a.d, y.a.h)) - Date.parse(when(x.a.d, x.a.h)) * -1 || 0);
  ordered.sort((x, y) => Date.parse(when(x.a.d, x.a.h)) - Date.parse(when(y.a.d, y.a.h)));
  for (const { a, i } of ordered) {
    const startedAt = when(a.d, a.h);
    const input = { typeKey: a.typeKey, startedAt, durationSec: Math.round(a.min * 60), source: 'manual', metrics: a.metrics ?? {} };
    const localDate = startedAt.slice(0, 10);
    const sameDay = records.filter((r) => r.localDate === localDate);
    const v = E.validateActivity(input, { now: NOW, profile, sameDay });
    const rec = { ...input, id: `a${i}`, localDate, loggedAt: NOW, validationStatus: v.status };
    if (v.status !== 'rejected') records.push(rec);
    result.attempts.push({
      i, typeKey: a.typeKey, want: a.want ?? null, minutes: a.min, daysAgo: a.d, status: v.status,
      issues: v.issues.map((x) => ({ code: x.code, severity: x.severity, message: x.message })), xp: 0, xpNote: null, id: rec.id,
    });
  }
  const byDay = new Map();
  for (const r of records) byDay.set(r.localDate, [...(byDay.get(r.localDate) ?? []), r]);
  for (const [, day] of byDay) {
    for (const award of E.computeDayXp({ activities: day, profile })) {
      const at = result.attempts.find((x) => x.id === award.activityId);
      if (!at) continue;
      at.xp += award.amount;
      if (award.amount === 0 && award.reason) at.xpNote = award.reason;
      else if (award.reason.includes('cap')) at.xpNote = award.reason;
    }
  }
  result.xpTotal = result.attempts.reduce((s, x) => s + x.xp, 0);
  for (const s of p.assess) {
    const r = E.scoreAssessment(s.typeKey, s.value, { profile, source: s.source });
    result.assessments.push({ typeKey: s.typeKey, value: s.value, source: s.source, ok: r.ok, score: r.score ?? null, uncapped: r.uncappedScore ?? null, capped: !!r.capped, status: r.status, issues: r.issues.map((x) => x.message) });
  }
  result.missingExercises = p.missing.filter((k) => !E.getExercise(k));
  return result;
}

// ── run every persona ──
const results = PERSONAS.map(replay);
const byId = new Map(results.map((r) => [r.id, r]));

// ── derived facts ──
for (const p of PERSONAS) {
  const r = byId.get(p.id);
  const f = { tags: new Set(p.tags) };
  f.rejected = r.attempts.some((a) => a.status === 'rejected');
  f.flagged = r.attempts.some((a) => a.status === 'flagged') || r.assessments.some((a) => a.status === 'flagged');
  f.noXpThirdSession = r.attempts.some((a) => a.xpNote?.includes('beyond two sessions'));
  f.noXpBackdated = r.attempts.some((a) => a.xpNote?.includes('more than 7 days'));
  f.dailyCap = r.attempts.some((a) => a.xpNote?.includes('cap reached'));
  f.sportGap = r.attempts.some((a) => a.want);
  f.exerciseGap = r.missingExercises.length > 0 || r.attempts.some((a) => a.issues.some((i) => i.code === 'unknown_exercise'));
  f.longSession = r.attempts.some((a) => a.minutes >= 90 && a.typeKey !== 'sleep');
  f.selfCapped = r.assessments.some((a) => a.capped);
  f.zeroXpAny = r.attempts.some((a) => a.status === 'accepted' && a.xp === 0 && a.typeKey !== 'steps' && !['hydration', 'nutrition', 'habit', 'sleep'].includes(a.typeKey));
  f.blocked = r.gate.length > 0;
  f.hydrationOverEntryCap = r.hydrationTargetMl > 3000;
  f.sleepOutOfBand = r.attempts.some((a) => a.typeKey === 'sleep' && (a.minutes / 60 < 7 || a.minutes / 60 > 9));
  f.stepsOnly = r.attempts.some((a) => a.typeKey === 'steps');
  f.speedFlag = r.attempts.some((a) => a.issues.some((i) => i.code === 'speed_elite'));
  f.overCap = p.attempts.some((a) => { const ty = E.getActivityType(a.typeKey); return ty && ty.xpCapMinutes > 0 && a.min > ty.xpCapMinutes; });
  p.facts = f;
}

// ── match findings to personas ──
const matches = {};
for (const F of FINDINGS) matches[F.id] = PERSONAS.filter((p) => F.when(p, byId.get(p.id), p.facts)).map((p) => p.id);
const featureMatches = {};
for (const X of FEATURES) featureMatches[X.id] = PERSONAS.filter((p) => X.when(p, byId.get(p.id), p.facts)).map((p) => p.id);
const strengthMatches = {};
for (const S of STRENGTHS) strengthMatches[S.id] = PERSONAS.filter((p) => S.when(p, byId.get(p.id), p.facts)).map((p) => p.id);

// ── controlled experiments ──
const pr = (sex, age, bw) => ({ sex, birthYear: YEAR - age, bodyweightKg: bw, heightCm: 175 });
const exp = {};
exp.ageGrading = [25, 40, 55, 70].map((age) => ({ age, run5k_28min: E.scoreAssessment('run_5k', 28 * 60, { profile: pr('male', age, 75), source: 'standardized_test' }).score, bench_e1rm_100kg: E.scoreAssessment('e1rm_bench', 100, { profile: pr('male', age, 75), source: 'standardized_test' }).score }));
exp.sex = ['male', 'female', 'unspecified'].map((sex) => ({ sex, run5k_25min: E.scoreAssessment('run_5k', 25 * 60, { profile: pr(sex, 30, 70), source: 'standardized_test' }).score, bench_e1rm_80kg_bw70: E.scoreAssessment('e1rm_bench', 80, { profile: pr(sex, 30, 70), source: 'standardized_test' }).score }));
const dayXp = (acts, profile = pr('male', 30, 80)) => {
  const recs = acts.map((a, i) => ({ typeKey: a.typeKey, startedAt: when(a.d ?? 0, a.h ?? 6), durationSec: a.min * 60, source: 'manual', metrics: a.metrics ?? {}, id: `x${i}`, localDate: when(a.d ?? 0, a.h ?? 6).slice(0, 10), loggedAt: NOW, validationStatus: 'accepted' }));
  return E.computeDayXp({ activities: recs, profile }).reduce((s, x) => s + x.amount, 0);
};
exp.xp = {
  oneHonestRun60: dayXp([{ typeKey: 'running', min: 60, metrics: { distanceKm: 10 } }]),
  twoSessions: dayXp([{ typeKey: 'running', min: 60, h: 6 }, { typeKey: 'strength_training', min: 60, h: 17 }]),
  threeSessions: dayXp([{ typeKey: 'running', min: 60, h: 6 }, { typeKey: 'strength_training', min: 60, h: 12 }, { typeKey: 'cycling', min: 60, h: 18 }]),
  fiveHourEndurance: dayXp([{ typeKey: 'running', min: 300, metrics: { distanceKm: 40 } }]),
  fiveHundredMinWod: dayXp([{ typeKey: 'wod', min: 75 }, { typeKey: 'hiit', min: 60, h: 17 }]),
  farm8x10min: dayXp(Array.from({ length: 8 }, (_, i) => ({ typeKey: 'bodyweight_training', min: 10, h: 6 + i * 2, metrics: { sets: [{ exerciseKey: 'push_up', reps: 15, weightKg: 0 }] } }))),
  walk120: dayXp([{ typeKey: 'walking', min: 120, metrics: { distanceKm: 8 } }]),
  rpe1: dayXp([{ typeKey: 'running', min: 45, metrics: { rpe: 1 } }]), rpe10: dayXp([{ typeKey: 'running', min: 45, metrics: { rpe: 10 } }]),
};
exp.sleepXp = [4, 5, 6, 6.9, 7, 8, 9, 10].map((h) => ({ hours: h, xp: dayXp([{ typeKey: 'sleep', min: h * 60, h: 0 }]) }));
exp.hydration = [40, 55, 70, 85, 100, 120, 140, 200, 300].map((bw) => ({ bw, targetMl: E.hydrationTargetMl(pr('male', 30, bw)) }));
const val = (a, bw = 92, sex = 'male') => E.validateActivity({ typeKey: a.typeKey, startedAt: when(a.d ?? 0, 7), durationSec: a.min * 60, source: 'manual', metrics: a.metrics ?? {} }, { now: NOW, profile: pr(sex, 30, bw), sameDay: [] });
const summ = (v) => ({ status: v.status, codes: v.issues.map((i) => i.code) });
const lift = (ex, reps, kg, bw, sex) => summ(val({ typeKey: 'strength_training', min: 60, metrics: { sets: [{ exerciseKey: ex, reps, weightKg: kg }] } }, bw, sex));
exp.thresholds = {
  run_5k_in_15_00: summ(val({ typeKey: 'running', min: 15, metrics: { distanceKm: 5 } })),
  run_5k_in_14_59: summ(val({ typeKey: 'running', min: 14.98, metrics: { distanceKm: 5 } })),
  run_5k_in_12_00: summ(val({ typeKey: 'running', min: 12, metrics: { distanceKm: 5 } })),
  swim_100m_in_55s_x_1500m: summ(val({ typeKey: 'swimming', min: 13.75, metrics: { distanceKm: 1.5 } })),
  deadlift_230kg_x1_at_57kg: lift('deadlift', 1, 230, 57, 'female'),
  deadlift_405_as_kg_x3_at_92kg: lift('deadlift', 3, 405, 92),
  deadlift_315_as_kg_x3_at_92kg: lift('deadlift', 3, 315, 92),
  squat_225_as_kg_x5_at_82kg: lift('back_squat', 5, 225, 82),
  bench_225_as_kg_x5_at_92kg: lift('bench_press', 5, 225, 92),
  swim_2000_typed_into_km_field: summ(val({ typeKey: 'swimming', min: 45, metrics: { distanceKm: 2000 } })),
  walk_9kmh_race_walker: summ(val({ typeKey: 'walking', min: 60, metrics: { distanceKm: 9.5 } })),
  water_3500ml_one_entry: summ(val({ typeKey: 'hydration', min: 0, metrics: { waterMl: 3500 } })),
  backdated_6_days: (() => { const v = E.computeDayXp({ activities: [{ typeKey: 'running', startedAt: when(6, 7), durationSec: 1800, source: 'manual', metrics: {}, id: 'b', localDate: when(6, 7).slice(0, 10), loggedAt: NOW, validationStatus: 'accepted' }], profile: pr('male', 30, 80) }); return v.reduce((s, x) => s + x.amount, 0); })(),
  backdated_8_days: (() => { const v = E.computeDayXp({ activities: [{ typeKey: 'running', startedAt: when(8, 7), durationSec: 1800, source: 'manual', metrics: {}, id: 'b', localDate: when(8, 7).slice(0, 10), loggedAt: NOW, validationStatus: 'accepted' }], profile: pr('male', 30, 80) }); return v.reduce((s, x) => s + x.amount, 0); })(),
  backdated_61_days_status: summ(val({ typeKey: 'running', min: 30, d: 61, metrics: { distanceKm: 5 } })),
};

// E3 detail: pounds typed into a kilogram field, scored as if it were true.
const slip = (key, ex, reps, lb, bw) => { const wrong = E.estimateOneRepMax(lb, reps), right = E.estimateOneRepMax(lb / 2.2046, reps); const sc = (v) => E.scoreAssessment(key, v, { profile: pr('male', 30, bw), source: 'workout_record' }).score; return { lift: ex, entered: `${lb} x${reps}`, bodyweightKg: bw, e1rmAsEntered: Math.round(wrong), e1rmTruth: Math.round(right), scoreAsEntered: sc(wrong), scoreTruth: sc(right) }; };
exp.unitSlip = [slip('e1rm_bench', 'bench_press', 5, 225, 92), slip('e1rm_squat', 'back_squat', 5, 315, 92), slip('e1rm_deadlift', 'deadlift', 3, 405, 92)];
exp.selfReportCap = ['max_pullups', 'e1rm_bench', 'run_5k'].map((k) => ({ k, self: E.scoreAssessment(k, k === 'max_pullups' ? 25 : k === 'e1rm_bench' ? 120 : 20 * 60, { profile: pr('male', 30, 80), source: 'self_reported' }), std: E.scoreAssessment(k, k === 'max_pullups' ? 25 : k === 'e1rm_bench' ? 120 : 20 * 60, { profile: pr('male', 30, 80), source: 'standardized_test' }) })).map((x) => ({ type: x.k, selfScore: x.self.score, selfUncapped: x.self.uncappedScore, stdScore: x.std.score }));

// ── write ──
const personas = PERSONAS.map(({ facts, ...p }) => ({ ...p, facts: { ...Object.fromEntries(Object.entries(facts).filter(([k]) => k !== 'tags')) }, result: byId.get(p.id) }));
const totals = {
  personas: PERSONAS.length,
  attempts: results.reduce((s, r) => s + r.attempts.length, 0),
  accepted: results.reduce((s, r) => s + r.attempts.filter((a) => a.status === 'accepted').length, 0),
  flagged: results.reduce((s, r) => s + r.attempts.filter((a) => a.status === 'flagged').length, 0),
  rejected: results.reduce((s, r) => s + r.attempts.filter((a) => a.status === 'rejected').length, 0),
  zeroXpAccepted: results.reduce((s, r) => s + r.attempts.filter((a) => a.status === 'accepted' && a.xp === 0 && !['hydration', 'nutrition', 'habit', 'sleep', 'steps'].includes(a.typeKey)).length, 0),
  assessments: results.reduce((s, r) => s + r.assessments.length, 0),
  assessmentsCapped: results.reduce((s, r) => s + r.assessments.filter((a) => a.capped).length, 0),
  assessmentsFlagged: results.reduce((s, r) => s + r.assessments.filter((a) => a.status === 'flagged').length, 0),
  blockedAtSignup: results.filter((r) => r.gate.length).length,
  engineVersion: E.ENGINE_VERSION,
  activityTypes: E.ACTIVITY_TYPES.length, disciplines: E.DISCIPLINES.length, exercises: E.EXERCISES?.length ?? null,
  ranOn: NOW,
};
writeFileSync(out, JSON.stringify({ totals, personas, findings: FINDINGS.map(({ when: _w, ...f }) => ({ ...f, personas: matches[f.id] })), features: FEATURES.map(({ when: _w, ...x }) => ({ ...x, personas: featureMatches[x.id] })), strengths: STRENGTHS.map(({ when: _w, ...s }) => ({ ...s, personas: strengthMatches[s.id] })), experiments: exp }, null, 2));
console.log(JSON.stringify(totals, null, 2));
