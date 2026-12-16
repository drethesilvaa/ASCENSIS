import { benchmarkName, hasWodScore, WOD_LIMITS } from './wod.js';
import { WOD_PLAUSIBLE } from '../config/benchmarks-wod.js';
import { ACTIVITY_LIMITS, getActivityType } from '../config/activities.js';
import { speedCeilings } from '../config/pace.js';
import { estimateOneRepMax, getExercise, SET_LIMITS, TEMPO_PATTERN, hasOneRepMax } from '../config/exercises.js';
import type {
  ActivityInput,
  ActivityRecord,
  ActivityValidationResult,
  AthleteProfile,
  ValidationIssue,
} from '../types.js';
import { DAY_MS, toMs } from '../util/math.js';

export interface ValidationContext {
  /** ISO instant "now", passed in so validation is reproducible. */
  now: string;
  profile: AthleteProfile;
  /** Other activities on the same local day (already stored, not deleted). */
  sameDay?: ActivityRecord[];
}

const isFiniteNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Validate one activity. The same rules apply to manual entries and to
 * imported records: an import is never trusted more than a manual log.
 *
 *  - `rejected`: physically impossible or malformed; it is not stored as progress.
 *  - `flagged`:  possible but unusual; stored, shown, excluded from XP and
 *                weighted down as evidence until reviewed.
 *  - `accepted`: everything else.
 */
/** More steps than this in a day is not a real count (ultramarathon days reach ~80,000). */
export const MAX_DAILY_STEPS = 120_000;

/** Ceiling for motor-assisted sessions (fast e-bikes are limited to 45 km/h). */
export const ASSISTED_MAX_SPEED_KMH = 60;

export function validateActivity(input: ActivityInput, ctx: ValidationContext): ActivityValidationResult {
  const issues: ValidationIssue[] = [];
  const error = (code: string, message: string, field?: string) => issues.push({ code, severity: 'error', message, field });
  const warn = (code: string, message: string, field?: string) => issues.push({ code, severity: 'warning', message, field });

  const type = getActivityType(input.typeKey);
  if (!type) {
    error('unknown_type', `Unknown activity type "${input.typeKey}".`, 'typeKey');
    return { status: 'rejected', issues };
  }

  const nowMs = toMs(ctx.now);
  const startMs = toMs(input.startedAt);
  if (!Number.isFinite(startMs)) {
    error('invalid_start', 'Start time is not a valid date.', 'startedAt');
    return { status: 'rejected', issues };
  }

  const m = input.metrics ?? {};
  const duration = input.durationSec;

  // ── time ──
  if (startMs - nowMs > ACTIVITY_LIMITS.futureToleranceSec * 1000) {
    error('in_future', 'An activity cannot start in the future.', 'startedAt');
  }
  if (!isFiniteNumber(duration) || duration < 0) {
    error('invalid_duration', 'Duration must be zero or a positive number of seconds.', 'durationSec');
  } else {
    if (startMs + duration * 1000 - nowMs > ACTIVITY_LIMITS.futureToleranceSec * 1000) {
      error('ends_in_future', 'An activity cannot end in the future.', 'durationSec');
    }
    const hasSets = (m.sets?.length ?? 0) > 0;
    if (type.requiresDuration && duration <= 0) {
      error('duration_required', `${type.name} needs a duration.`, 'durationSec');
    } else if (duration > 0 || (type.requiresDuration && !hasSets)) {
      if (type.limits.maxDurationSec > 0 && duration > type.limits.maxDurationSec) {
        error('duration_too_long', `${type.name} cannot last longer than ${Math.round(type.limits.maxDurationSec / 3600)} hours.`, 'durationSec');
      } else if (duration > 0 && duration < type.limits.minDurationSec) {
        warn('duration_very_short', `That is a very short ${type.name.toLowerCase()} session.`, 'durationSec');
      }
    }
  }

  if (input.source === 'manual' || input.source === 'live') {
    const ageDays = (nowMs - startMs) / DAY_MS;
    if (ageDays > ACTIVITY_LIMITS.flagBackdateDays) {
      warn('backdated', `Logged more than ${ACTIVITY_LIMITS.flagBackdateDays} days after it happened. It is kept in your history and held for review.`, 'startedAt');
    }
  }

  // ── distance & speed ──
  if (m.distanceKm != null) {
    if (!isFiniteNumber(m.distanceKm) || m.distanceKm < 0) {
      error('invalid_distance', 'Distance must be a positive number.', 'distanceKm');
    } else if (m.distanceKm > 0) {
      if (type.limits.maxDistanceKm && m.distanceKm > type.limits.maxDistanceKm) {
        error('distance_implausible', `${m.distanceKm} km is beyond what a single ${type.name.toLowerCase()} session can cover.`, 'distanceKm');
      }
      if (isFiniteNumber(duration) && duration > 0) {
        const speed = m.distanceKm / (duration / 3600);
        if (input.assisted) {
          // Motor assistance: no elite flag (it is never evidence), only a road-legal ceiling.
          if (speed > ASSISTED_MAX_SPEED_KMH) error('speed_impossible', `An average of ${speed.toFixed(1)} km/h is beyond an assisted ${type.name.toLowerCase()} session. Check the distance and time.`, 'distanceKm');
        } else {
          // A pace curve where one exists (running, swimming); fixed limits otherwise.
          const curve = speedCeilings(type.key, m.distanceKm);
          const impossible = curve?.impossibleKmh ?? type.limits.maxSpeedKmh;
          const veryFast = curve?.veryFastKmh ?? type.limits.flagSpeedKmh;
          const over = curve ? ` over ${m.distanceKm} km` : '';
          if (impossible && speed > impossible) {
            error('speed_impossible', `An average of ${speed.toFixed(1)} km/h${over} is faster than the world record for ${type.name.toLowerCase()}. Check the distance and time.`, 'distanceKm');
          } else if (veryFast && speed > veryFast) {
            // Code kept as speed_elite for compatibility; the wording is "very fast", not "elite" (I18).
            warn('speed_elite', `An average of ${speed.toFixed(1)} km/h${over} is very fast, close to world-class for ${type.name.toLowerCase()}. It is recorded and held for a quick review.`, 'distanceKm');
          }
        }
      }
    }
  }

  // ── heart rate, RPE, power, elevation ──
  const { heartRate, rpe } = ACTIVITY_LIMITS;
  for (const [field, value] of [['avgHeartRate', m.avgHeartRate], ['maxHeartRate', m.maxHeartRate]] as const) {
    if (value != null && (!isFiniteNumber(value) || value < heartRate.min || value > heartRate.max)) {
      error('heart_rate_out_of_range', `Heart rate must be between ${heartRate.min} and ${heartRate.max} bpm.`, field);
    }
  }
  if (m.hrSeries?.some((p) => !Array.isArray(p) || !isFiniteNumber(p[0]) || !isFiniteNumber(p[1]) || p[0] < 0 || p[1] < heartRate.min || p[1] > heartRate.max)) {
    error('heart_rate_out_of_range', `Heart rate must be between ${heartRate.min} and ${heartRate.max} bpm.`, 'hrSeries');
  }
  if (isFiniteNumber(m.avgHeartRate) && isFiniteNumber(m.maxHeartRate) && m.avgHeartRate > m.maxHeartRate) {
    error('heart_rate_inconsistent', 'Average heart rate cannot be higher than the maximum.', 'avgHeartRate');
  }
  if (m.rpe != null && (!isFiniteNumber(m.rpe) || m.rpe < rpe.min || m.rpe > rpe.max)) {
    error('rpe_out_of_range', 'Effort (RPE) must be between 1 and 10.', 'rpe');
  }
  if (m.avgPowerW != null && (!isFiniteNumber(m.avgPowerW) || m.avgPowerW < 0 || m.avgPowerW > 2500)) {
    error('power_out_of_range', 'Average power must be between 0 and 2500 W.', 'avgPowerW');
  }
  if (m.elevationGainM != null && (!isFiniteNumber(m.elevationGainM) || m.elevationGainM < 0 || m.elevationGainM > 20000)) {
    error('elevation_out_of_range', 'Elevation gain must be between 0 and 20 000 m.', 'elevationGainM');
  }
  if (m.caloriesKcal != null && (!isFiniteNumber(m.caloriesKcal) || m.caloriesKcal < 0 || m.caloriesKcal > 20000)) {
    error('calories_out_of_range', 'Calories must be between 0 and 20 000 kcal.', 'caloriesKcal');
  }
  const roundsMax = hasWodScore(input.typeKey) ? WOD_LIMITS.roundsMax : 60;
  if (m.rounds != null && (!isFiniteNumber(m.rounds) || m.rounds < 0 || m.rounds > roundsMax)) {
    error('rounds_out_of_range', `Rounds must be between 0 and ${roundsMax}.`, 'rounds');
  }

  // ── WOD score ──
  const wod = hasWodScore(input.typeKey) ? m.wod : null;
  if (wod) {
    if (wod.format === 'for_time' && !wod.capped && wod.timeSec && isFiniteNumber(duration) && wod.timeSec > duration + WOD_PLAUSIBLE.timeSlackSec) {
      error('wod_time_exceeds_session', 'The WOD time is longer than the whole session.', 'wod');
    }
    // Only a result that would set a record is checked: named benchmark, Rx or scaled chosen.
    const name = benchmarkName(m.label);
    if (name && wod.division) {
      const room = wod.division === 'scaled' ? 2 : 1;
      const load = ctx.profile.bodyweightKg ? Math.min(WOD_PLAUSIBLE.maxLoadKg, ctx.profile.bodyweightKg * ACTIVITY_LIMITS.flagRelativeLoad) : WOD_PLAUSIBLE.maxLoadKg;
      const implausible =
        (wod.format === 'for_time' && !wod.capped && !!wod.timeSec && wod.timeSec < (WOD_PLAUSIBLE.minSec[name] ?? WOD_PLAUSIBLE.defaultMinSec) / room) ||
        (wod.format === 'amrap' && (m.rounds ?? 0) > (WOD_PLAUSIBLE.maxRounds[name] ?? WOD_PLAUSIBLE.defaultMaxRounds) * room) ||
        (wod.format === 'max_load' && (wod.loadKg ?? 0) > load) ||
        (wod.format !== 'amrap' && (wod.totalReps ?? 0) > (WOD_PLAUSIBLE.maxReps[name] ?? WOD_PLAUSIBLE.defaultMaxReps) * room);
      if (implausible) warn('wod_score_extraordinary', 'This benchmark score is beyond what top athletes manage. It is recorded and held for review.', 'wod');
    }
  }

  // ── splits ──
  if (m.splitsSecPerKm && m.splitsSecPerKm.length > 0) {
    if (m.splitsSecPerKm.some((s) => !isFiniteNumber(s) || s < 130 || s > 1800)) {
      error('invalid_splits', 'Each kilometre split must be between 2:10 and 30:00.', 'splitsSecPerKm');
    } else if (isFiniteNumber(duration) && duration > 0) {
      const total = m.splitsSecPerKm.reduce((s, v) => s + v, 0);
      if (total > duration * 1.05) {
        error('splits_exceed_duration', 'The splits add up to more than the total time.', 'splitsSecPerKm');
      }
    }
  }

  // ── strength sets ──
  if (m.sets && m.sets.length > 0) {
    if (m.sets.length > ACTIVITY_LIMITS.maxSetsPerSession) {
      error('too_many_sets', `A session cannot have more than ${ACTIVITY_LIMITS.maxSetsPerSession} sets.`, 'sets');
    }
    m.sets.forEach((set, i) => {
      const field = `sets[${i}]`;
      const exercise = getExercise(set.exerciseKey);
      if (!exercise) {
        error('unknown_exercise', `Unknown exercise "${set.exerciseKey}".`, field);
        return;
      }
      if (!isFiniteNumber(set.reps) || set.reps < 0 || set.reps > ACTIVITY_LIMITS.maxSetReps || !Number.isInteger(set.reps)) {
        error('invalid_reps', `Reps must be a whole number between 0 and ${ACTIVITY_LIMITS.maxSetReps}.`, field);
      }
      if (!isFiniteNumber(set.weightKg) || set.weightKg < 0 || set.weightKg > ACTIVITY_LIMITS.maxSetWeightKg) {
        error('invalid_weight', `Weight must be between 0 and ${ACTIVITY_LIMITS.maxSetWeightKg} kg.`, field);
      }
      if (set.holdSec != null && (!isFiniteNumber(set.holdSec) || set.holdSec < 0 || set.holdSec > ACTIVITY_LIMITS.maxHoldSec)) {
        error('invalid_hold', 'A hold must be between 0 and 60 minutes.', field);
      }
      for (const [name, max] of [['distanceM', SET_LIMITS.distanceMMax], ['calories', SET_LIMITS.caloriesMax], ['percent1rm', SET_LIMITS.percent1rmMax], ['heightCm', SET_LIMITS.heightCmMax]] as const) {
        const value = set[name];
        if (value != null && (!isFiniteNumber(value) || value < 0 || value > max)) error('invalid_set_value', `${name} must be between 0 and ${max}.`, field);
      }
      if (set.tempo && !TEMPO_PATTERN.test(set.tempo)) error('invalid_tempo', 'Write tempo as three or four digits, like 31X1.', field);
      if (exercise.mode === 'cardio' && !set.distanceM && !set.calories) {
        error('empty_set', `${exercise.name} needs metres or calories.`, field);
      }
      if (set.rpe != null && (!isFiniteNumber(set.rpe) || set.rpe < 1 || set.rpe > 10)) {
        error('rpe_out_of_range', 'Set RPE must be between 1 and 10.', field);
      }
      if (exercise.mode === 'hold' && !(set.holdSec && set.holdSec > 0)) {
        warn('hold_without_time', `${exercise.name} is a timed hold. Add the seconds held to have it count.`, field);
      }
      if (hasOneRepMax(exercise) && set.style !== 'missed' && isFiniteNumber(set.weightKg) && isFiniteNumber(set.reps) && ctx.profile.bodyweightKg) {
        const e1rm = estimateOneRepMax(set.weightKg, set.reps);
        if (e1rm && e1rm / ctx.profile.bodyweightKg > ACTIVITY_LIMITS.flagRelativeLoad) {
          warn('load_extraordinary', `${exercise.name}: an estimated max above ${ACTIVITY_LIMITS.flagRelativeLoad}× bodyweight is held for review.`, field);
        }
      }
    });
  } else if (type.fields.includes('sets') && !type.requiresDuration && !(isFiniteNumber(duration) && duration > 0)) {
    error('empty_session', 'Add at least one set or a duration.', 'sets');
  }

  // ── lifestyle ──
  if (m.sleepQuality != null && (!isFiniteNumber(m.sleepQuality) || m.sleepQuality < 1 || m.sleepQuality > 5)) {
    error('sleep_quality_out_of_range', 'Sleep quality must be between 1 and 5.', 'sleepQuality');
  }
  if (m.steps != null) {
    if (!Number.isInteger(m.steps) || m.steps < 0 || m.steps > MAX_DAILY_STEPS) {
      error('invalid_steps', `Steps must be a whole number up to ${MAX_DAILY_STEPS.toLocaleString('en-US')}.`, 'steps');
    }
  }

  if (m.waterMl != null) {
    if (!isFiniteNumber(m.waterMl) || m.waterMl <= 0) {
      error('invalid_water', 'Water must be a positive amount in millilitres.', 'waterMl');
    } else if (m.waterMl > ACTIVITY_LIMITS.maxWaterMlPerEntry) {
      error('water_too_much', `A single entry cannot exceed ${ACTIVITY_LIMITS.maxWaterMlPerEntry} ml. Drinking far more than you need is not rewarded.`, 'waterMl');
    } else {
      const dayTotal = (ctx.sameDay ?? []).reduce((s, a) => s + (a.metrics.waterMl ?? 0), 0) + m.waterMl;
      if (dayTotal > ACTIVITY_LIMITS.flagDailyWaterMl) {
        warn('water_daily_high', `More than ${ACTIVITY_LIMITS.flagDailyWaterMl / 1000} L of water in a day is unusual and held for review.`, 'waterMl');
      }
    }
  }
  if (m.meals) {
    if (m.meals.length > 12) error('too_many_meals', 'A single log cannot hold more than 12 meals.', 'meals');
    for (const meal of m.meals) {
      if (!meal.name || meal.name.trim().length === 0) error('meal_without_name', 'Each meal needs a name.', 'meals');
      for (const item of meal.items ?? []) {
        for (const [field, value, max] of [
          ['kcal', item.kcal, ACTIVITY_LIMITS.maxKcalPerItem],
          ['proteinG', item.proteinG, 500],
          ['carbsG', item.carbsG, 1000],
          ['fatG', item.fatG, 500],
        ] as const) {
          if (value != null && (!isFiniteNumber(value) || value < 0 || value > max)) {
            error('invalid_nutrition_value', `${item.name}: ${field} must be between 0 and ${max}.`, 'meals');
          }
        }
      }
    }
  }
  if (input.typeKey === 'nutrition' && !(m.meals && m.meals.length > 0) && !(m.waterMl && m.waterMl > 0)) {
    error('empty_nutrition_log', 'Add at least one meal or a water amount.', 'meals');
  }
  if (input.typeKey === 'hydration' && !(m.waterMl && m.waterMl > 0)) {
    error('empty_hydration_log', 'Add a water amount.', 'waterMl');
  }
  if (input.typeKey === 'habit' && !(m.label && m.label.trim().length > 0)) {
    error('habit_without_label', 'Name the habit you completed.', 'label');
  }

  // ── day-level sanity ──
  if (type.isTraining && isFiniteNumber(duration) && ctx.sameDay) {
    const dayTraining = ctx.sameDay
      .filter((a) => getActivityType(a.typeKey)?.isTraining && a.validationStatus !== 'rejected' && a.validationStatus !== 'duplicate')
      .reduce((s, a) => s + a.durationSec, 0);
    if (dayTraining + duration > ACTIVITY_LIMITS.flagDailyTrainingSec) {
      warn('daily_training_excessive', 'That is more than eight hours of training in one day. It is recorded, held for review and earns no extra XP.', 'durationSec');
    }
  }

  const hasError = issues.some((i) => i.severity === 'error');
  const hasWarning = issues.some((i) => i.severity === 'warning' && i.code !== 'duration_very_short' && i.code !== 'hold_without_time');
  return { status: hasError ? 'rejected' : hasWarning ? 'flagged' : 'accepted', issues };
}
