import { hasOneRepMax } from '../config/exercises.js';
import { estimateOneRepMax, getExercise } from '../config/exercises.js';
import { hasWodScore, wodRecord } from './wod.js';
import { evidenceSourceForActivity } from './sources.js';
import type { ActivityInput, AthleteProfile, EvidenceSource } from '../types.js';
import { mean, round, stdDev } from '../util/math.js';

/** A measurement extracted from an activity, ready to be scored as evidence. */
export interface DerivedMeasurement {
  assessmentType: string;
  rawValue: number;
  unit: string;
  source: EvidenceSource;
  note: string;
}

/** A candidate personal record. The caller compares it with the stored best. */
export interface RecordCandidate {
  key: string;
  label: string;
  value: number;
  unit: string;
  better: 'higher' | 'lower';
}

export interface DerivationResult {
  measurements: DerivedMeasurement[];
  records: RecordCandidate[];
}

export const RUN_DISTANCES: readonly { km: number; type: string; label: string; recordKey: string }[] = [
  { km: 1, type: 'run_1k', label: '1 km', recordKey: 'run:1k' },
  { km: 5, type: 'run_5k', label: '5 km', recordKey: 'run:5k' },
  { km: 10, type: 'run_10k', label: '10 km', recordKey: 'run:10k' },
  { km: 21.0975, type: 'run_half_marathon', label: 'Half marathon', recordKey: 'run:half_marathon' },
  { km: 42.195, type: 'run_marathon', label: 'Marathon', recordKey: 'run:marathon' },
];

/** Riegel's endurance exponent, used only to convert *down* to the nearest standard distance. */
export const RIEGEL_RUN = 1.06;
const RIEGEL_SWIM = 1.03;

function evidenceSourceFor(activity: ActivityInput, structured: boolean): EvidenceSource {
  return evidenceSourceForActivity(activity.source, structured);
}

/**
 * Extract scoreable measurements and record candidates from one activity.
 *
 * Everything derived here is ordinary training evidence (`workout_record`,
 * `manual_activity` or `wearable_import`), never a standardized test. A
 * training run converted to a 5 km time is an honest lower bound on what the
 * athlete can do, which is why indicator scoring takes the *best recent*
 * derived result rather than the average.
 */
export function deriveFromActivity(activity: ActivityInput, profile: AthleteProfile): DerivationResult {
  const measurements: DerivedMeasurement[] = [];
  const records: RecordCandidate[] = [];
  // Assisted efforts say nothing about the athlete's own capacity (D20).
  if (activity.assisted) return { measurements, records };
  const m = activity.metrics ?? {};
  const duration = activity.durationSec;

  // ── strength sets ──
  if (m.sets && m.sets.length > 0) {
    const source = evidenceSourceFor(activity, true);
    const byExercise = new Map<string, typeof m.sets>();
    for (const set of m.sets) {
      if (set.isWarmup || set.style === 'missed' || set.fromWod) continue;
      const list = byExercise.get(set.exerciseKey) ?? [];
      list.push(set);
      byExercise.set(set.exerciseKey, list);
    }
    for (const [exerciseKey, sets] of byExercise) {
      const exercise = getExercise(exerciseKey);
      if (!exercise) continue;

      if (hasOneRepMax(exercise)) {
        let best = 0;
        let bestSet = '';
        for (const s of sets) {
          const e1rm = estimateOneRepMax(s.weightKg, s.reps);
          if (e1rm && e1rm > best) {
            best = e1rm;
            bestSet = `${s.weightKg} kg × ${s.reps}`;
          }
        }
        if (best > 0) {
          const value = round(best, 1);
          records.push({ key: `e1rm:${exerciseKey}`, label: `${exercise.name} est. 1RM`, value, unit: 'kg', better: 'higher' });
          const note = `Estimated from ${bestSet} (Epley)`;
          if (exercise.benchmark?.e1rm) measurements.push({ assessmentType: exercise.benchmark.e1rm, rawValue: value, unit: 'kg', source, note });
          if (exercise.benchmark?.absolute) measurements.push({ assessmentType: exercise.benchmark.absolute, rawValue: value, unit: 'kg', source, note });
        }
      } else if (exercise.mode === 'bodyweight') {
        // Only unweighted sets count toward a max-reps benchmark.
        const unweighted = sets.filter((s) => !s.weightKg);
        const reps = Math.max(0, ...unweighted.map((s) => s.reps));
        // The max-reps benchmark is a test of strict work: a kip is a record, not that test.
        const strictReps = Math.max(0, ...unweighted.filter((s) => s.style !== 'kipping' && s.style !== 'butterfly').map((s) => s.reps));
        if (reps > 0) {
          records.push({ key: `reps:${exerciseKey}`, label: `${exercise.name} max reps`, value: reps, unit: 'reps', better: 'higher' });
          if (exercise.benchmark?.maxReps && strictReps > 0) {
            measurements.push({ assessmentType: exercise.benchmark.maxReps, rawValue: strictReps, unit: 'reps', source, note: 'Best unbroken set in a logged session' });
          }
        }
      } else if (exercise.mode === 'hold') {
        const hold = Math.max(0, ...sets.map((s) => s.holdSec ?? 0));
        if (hold > 0) {
          records.push({ key: `hold:${exerciseKey}`, label: `${exercise.name} longest hold`, value: hold, unit: 'sec', better: 'higher' });
          if (exercise.benchmark?.hold) {
            measurements.push({ assessmentType: exercise.benchmark.hold, rawValue: hold, unit: 'sec', source, note: 'Longest hold in a logged session' });
          }
        }
      }
    }
  }

  // ── benchmark WODs ──
  if (hasWodScore(activity.typeKey)) {
    const record = wodRecord(m.label, m.wod, m.rounds);
    if (record) records.push(record);
  }

  // An indoor ride's "distance" is the trainer's estimate, not ground covered.
  const distance = activity.indoor && activity.typeKey === 'cycling' ? 0 : (m.distanceKm ?? 0);
  const source = evidenceSourceFor(activity, false);

  // ── running ──
  if (activity.typeKey === 'running' && distance > 0 && duration > 0) {
    // Largest standard distance fully covered by this run (1% GPS tolerance).
    const standard = [...RUN_DISTANCES].reverse().find((d) => distance >= d.km * 0.99);
    if (standard) {
      const time = round(duration * (standard.km / distance) ** RIEGEL_RUN, 1);
      measurements.push({
        assessmentType: standard.type,
        rawValue: time,
        unit: 'sec',
        source,
        note: distance > standard.km * 1.01 ? `Converted from ${round(distance, 2)} km (Riegel, exponent ${RIEGEL_RUN})` : 'Recorded run',
      });
      records.push({ key: standard.recordKey, label: `${standard.label} run`, value: time, unit: 'sec', better: 'lower' });
    }
    if (distance >= 3) {
      measurements.push({ assessmentType: 'longest_run', rawValue: round(distance, 2), unit: 'km', source, note: 'Single continuous run' });
    }
    records.push({ key: 'run:longest', label: 'Longest run', value: round(distance, 2), unit: 'km', better: 'higher' });

    if (m.splitsSecPerKm && m.splitsSecPerKm.length >= 3) {
      const cv = (stdDev(m.splitsSecPerKm) / mean(m.splitsSecPerKm)) * 100;
      measurements.push({ assessmentType: 'even_pace_cv', rawValue: round(cv, 2), unit: 'pct', source, note: `Variation across ${m.splitsSecPerKm.length} km splits` });
    }
    if (m.avgHeartRate && duration >= 20 * 60) {
      const metresPerMinute = (distance * 1000) / (duration / 60);
      measurements.push({
        assessmentType: 'run_efficiency',
        rawValue: round(metresPerMinute / m.avgHeartRate, 3),
        unit: 'ratio',
        source,
        note: `${round(metresPerMinute, 0)} m/min at ${m.avgHeartRate} bpm`,
      });
    }
  }

  // ── cycling ──
  if (activity.typeKey === 'cycling' && duration > 0) {
    if (distance >= 10) {
      measurements.push({ assessmentType: 'longest_ride', rawValue: round(distance, 1), unit: 'km', source, note: 'Single ride' });
    }
    if (distance > 0) records.push({ key: 'ride:longest', label: 'Longest ride', value: round(distance, 1), unit: 'km', better: 'higher' });
    const minutes = duration / 60;
    if (m.avgPowerW && profile.bodyweightKg && minutes >= 20 && minutes <= 70) {
      // 20–30 min best effort ≈ FTP / 0.95; an hour at that power *is* FTP.
      const ftp = m.avgPowerW * (minutes <= 30 ? 0.95 : 1);
      measurements.push({
        assessmentType: 'ftp_wkg',
        rawValue: round(ftp / profile.bodyweightKg, 2),
        unit: 'w_per_kg',
        source,
        note: `From ${m.avgPowerW} W average over ${round(minutes, 0)} min`,
      });
    }
  }

  // ── swimming ──
  if (activity.typeKey === 'swimming' && distance > 0 && duration > 0) {
    const metres = distance * 1000;
    if (metres >= 200) measurements.push({ assessmentType: 'longest_swim', rawValue: round(metres, 0), unit: 'm', source, note: 'Single continuous swim' });
    records.push({ key: 'swim:longest', label: 'Longest swim', value: round(metres, 0), unit: 'm', better: 'higher' });
    if (metres >= 396 && metres < 1500) {
      const time = round(duration * (400 / metres) ** RIEGEL_SWIM, 1);
      measurements.push({ assessmentType: 'swim_400m', rawValue: time, unit: 'sec', source, note: metres > 404 ? `Converted from ${round(metres, 0)} m` : 'Recorded swim' });
      records.push({ key: 'swim:400m', label: '400 m swim', value: time, unit: 'sec', better: 'lower' });
    } else if (metres >= 99 && metres < 396) {
      const time = round(duration * (100 / metres) ** RIEGEL_SWIM, 1);
      measurements.push({ assessmentType: 'swim_100m', rawValue: time, unit: 'sec', source, note: metres > 101 ? `Converted from ${round(metres, 0)} m` : 'Recorded swim' });
      records.push({ key: 'swim:100m', label: '100 m swim', value: time, unit: 'sec', better: 'lower' });
    }
  }

  return { measurements, records };
}

/** True when `candidate` beats `previousBest` (or there is no previous best). */
export function isNewRecord(candidate: RecordCandidate, previousBest: number | null | undefined): boolean {
  if (previousBest == null) return true;
  return candidate.better === 'higher' ? candidate.value > previousBest : candidate.value < previousBest;
}
