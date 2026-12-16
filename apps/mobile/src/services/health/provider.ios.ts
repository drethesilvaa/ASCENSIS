import { ACTIVITY_TYPES, buildHeatmap, downsampleHeartRate, elevationGainFromSamples, HEATMAP_CAPTURE_TYPES, ROUTE_ACTIVITY_TYPES, routeFromSamples, SPLIT_ACTIVITY_TYPES, splitsFromSamples } from '@ascensis/engine';
import type * as HealthKit from '@kingstinct/react-native-healthkit';
import { TurboModuleRegistry } from 'react-native';
import { NOT_IN_BUILD, typeKeyFor, type HealthProvider, type HealthReadResult, type HealthSample, type HealthWorkout } from './types';

type HK = typeof HealthKit;

/**
 * Loaded lazily: in a build without the native module (Expo Go, an older dev build)
 * requiring it throws, and the dev error screen shows that even though it is caught.
 * HealthKit runs on Nitro, so look for Nitro first and never require the library without it.
 */
function load(): HK | null {
  if (!TurboModuleRegistry.get('NitroModules')) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@kingstinct/react-native-healthkit') as HK;
  } catch {
    return null;
  }
}

const READ = [
  'HKWorkoutTypeIdentifier',
  'HKCategoryTypeIdentifierSleepAnalysis',
  'HKQuantityTypeIdentifierRestingHeartRate',
  'HKQuantityTypeIdentifierDietaryWater',
  'HKQuantityTypeIdentifierHeartRate',
  'HKQuantityTypeIdentifierDistanceWalkingRunning',
  'HKQuantityTypeIdentifierDistanceCycling',
  'HKQuantityTypeIdentifierDistanceSwimming',
  'HKWorkoutRouteTypeIdentifier',
  'HKQuantityTypeIdentifierStepCount',
  'HKQuantityTypeIdentifierActiveEnergyBurned',
] as const;

const toKm = (quantity: number, unit: string): number | null => {
  if (unit === 'm') return quantity / 1000;
  if (unit === 'km') return quantity;
  if (unit === 'mi') return quantity * 1.609344;
  if (unit === 'yd') return quantity * 0.0009144;
  if (unit === 'ft') return quantity * 0.0003048;
  return null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** HKElevationAscended comes through as a quantity ({ quantity, unit }) or a bare number of metres. */
function elevationAscendedM(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return Math.round(value);
  if (value && typeof value === 'object' && 'quantity' in value) {
    const { quantity, unit } = value as { quantity: unknown; unit?: unknown };
    if (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity < 0) return null;
    return Math.round(unit === 'ft' ? quantity * 0.3048 : unit === 'cm' ? quantity / 100 : quantity);
  }
  return null;
}

/** A workout's own energy total, for recordings without active-energy samples. */
function energyKcal(value: { quantity: number; unit: string } | null | undefined): number | null {
  if (!value || !Number.isFinite(value.quantity)) return null;
  if (value.unit === 'kcal' || value.unit === 'Cal') return value.quantity;
  if (value.unit === 'kJ') return value.quantity / 4.184;
  return null;
}

const SLEEP_GAP_MS = 90 * 60_000;

/**
 * Apple Health (HealthKit), read-only.
 *
 * Notes on what is deliberately not imported:
 *  - Heart-rate variability: HealthKit reports SDNN, Ascensis scores RMSSD.
 *    They are different measurements, so HRV is not imported on iOS.
 *  - HealthKit never tells an app whether read access was granted (a privacy
 *    rule of the platform), so "granted" here means "the request was shown".
 */
export const healthProvider: HealthProvider = {
  key: 'apple_health',
  name: 'Apple Health',
  reads: ['Workouts', 'Sleep', 'Steps', 'Resting heart rate', 'Water', 'Workout heart rate, distance and calories', 'Workout routes (GPS)'],

  async availability() {
    const hk = load();
    if (!hk) return { available: false, reason: NOT_IN_BUILD };
    try {
      return (await hk.isHealthDataAvailableAsync()) ? { available: true } : { available: false, reason: 'Health data is not available on this device.' };
    } catch {
      return { available: false, reason: NOT_IN_BUILD };
    }
  },

  async requestPermissions() {
    const hk = load();
    if (!hk) return { granted: false, scopes: [] };
    const granted = await hk.requestAuthorization({ toRead: READ });
    return { granted, scopes: [...READ] };
  },

  async hasUnaskedTypes() {
    const hk = load();
    if (!hk) return false;
    // AuthorizationRequestStatus.shouldRequest: at least one type has never been shown to the athlete.
    return (await hk.getRequestStatusForAuthorization({ toRead: READ })) === 1;
  },

  async check() {
    const hk = load();
    if (!hk) throw new Error(NOT_IN_BUILD);
    // HealthKit never says whether read access was granted: with access off it returns no workouts,
    // so `exerciseAllowed` stays true here and an empty result means "none, or access is off".
    const since = new Date(Date.now() - 30 * 86_400_000);
    const proxies = await hk.queryWorkoutSamples({ limit: 0, ascending: false, filter: { date: { startDate: since } } });
    const sources = new Set<string>();
    let newest: string | undefined;
    for (const proxy of proxies) {
      const w = proxy.toJSON();
      const name = w.sourceRevision?.source?.name;
      if (name) sources.add(name);
      const start = new Date(w.startDate).toISOString();
      if (!newest || start > newest) newest = start;
    }
    return { exerciseAllowed: true, workouts: proxies.length, sources: [...sources], newest };
  },

  async read(since: Date): Promise<HealthReadResult> {
    const hk = load();
    if (!hk) return { workouts: [], samples: [] };
    const filter = { date: { startDate: since } };
    const workouts: HealthWorkout[] = [];
    const samples: HealthSample[] = [];

    // ── workouts ──
    const proxies = await hk.queryWorkoutSamples({ limit: 0, ascending: true, filter });
    for (const proxy of proxies) {
      try {
        const w = proxy.toJSON();
        // Strava writes a second copy of workouts to Apple Health. Ascensis
        // should not import that copy; the athlete's watch/phone record is the
        // canonical Health workout for this integration.
        const sourceApp = w.sourceRevision?.source?.name;
        if (typeof sourceApp === 'string' && sourceApp.trim().toLowerCase() === 'strava') continue;
        const typeName = hk.WorkoutActivityType[w.workoutActivityType] ?? 'other';
        // Workouts recorded by the Ascensis watch app say which Ascensis type they are.
        const meta = w.metadata as Record<string, unknown> | undefined;
        const tagged = meta?.AscensisTypeKey;
        const followed = typeof meta?.AscensisRouteId === 'string' && UUID.test(meta.AscensisRouteId) ? meta.AscensisRouteId : undefined;
        const { typeKey, label } = typeof tagged === 'string' && ACTIVITY_TYPES.some((t) => t.key === tagged) ? { typeKey: tagged, label: undefined } : typeKeyFor('healthKit', typeName);
        const metrics: HealthWorkout['metrics'] = {};
        const km = w.totalDistance ? toKm(w.totalDistance.quantity, w.totalDistance.unit) : null;
        if (km && km > 0) metrics.distanceKm = Math.round(km * 1000) / 1000;
        if (label) metrics.label = label;
        // Some recordings carry distance only as samples, with no total on the workout.
        if (!metrics.distanceKm) {
          try {
            const metres = (await proxy.getStatistic('HKQuantityTypeIdentifierDistanceWalkingRunning', 'm'))?.sumQuantity?.quantity;
            if (metres && metres > 0) metrics.distanceKm = Math.round(metres) / 1000;
          } catch {
            // Distance is optional detail.
          }
        }
        try {
          const hr = await proxy.getStatistic('HKQuantityTypeIdentifierHeartRate', 'count/min');
          if (hr?.averageQuantity) metrics.avgHeartRate = Math.round(hr.averageQuantity.quantity);
          if (hr?.maximumQuantity) metrics.maxHeartRate = Math.round(hr.maximumQuantity.quantity);
          // The beats themselves, averaged into a short series for the curve and the time in each zone:
          // the ones tied to the workout, else any recorded between its start and end.
          if (hr?.averageQuantity) {
            const startDate = new Date(w.startDate);
            const endDate = new Date(w.endDate);
            let beats = await hk.queryQuantitySamples('HKQuantityTypeIdentifierHeartRate', { limit: 0, ascending: true, unit: 'count/min', filter: { workout: proxy } });
            if (beats.length < 3) beats = await hk.queryQuantitySamples('HKQuantityTypeIdentifierHeartRate', { limit: 0, ascending: true, unit: 'count/min', filter: { date: { startDate, endDate } } });
            const series = downsampleHeartRate(beats.map((b) => ({ timeMs: new Date(b.startDate).getTime(), bpm: b.quantity })), startDate.getTime(), (endDate.getTime() - startDate.getTime()) / 1000);
            if (series.length >= 3) metrics.hrSeries = series;
          }
        } catch {
          // Heart rate is optional detail; a workout without it is still a workout.
        }
        let kcal: number | null = null;
        try {
          kcal = (await proxy.getStatistic('HKQuantityTypeIdentifierActiveEnergyBurned', 'kcal'))?.sumQuantity?.quantity ?? null;
        } catch {
          // Energy is optional detail too.
        }
        kcal ??= energyKcal(w.totalEnergyBurned);
        if (kcal && kcal > 0 && kcal <= 20_000) metrics.caloriesKcal = Math.round(kcal);
        let route: string | undefined;
        if (ROUTE_ACTIVITY_TYPES.includes(typeKey)) {
          try {
            const routes = await proxy.getWorkoutRoutes();
            const locations = routes.flatMap((r) => r.locations);
            route = routeFromSamples(locations.map((l) => ({ latitude: l.latitude, longitude: l.longitude, accuracy: l.horizontalAccuracy }))) ?? undefined;
            // Per-km splits from the timed points, whichever app recorded the run (Strava, Garmin, Workout…).
            // Climb: what the recording app measured (barometer), else from the GPS altitudes.
            const ascended = elevationAscendedM(meta?.HKElevationAscended);
            const climb = ascended ?? elevationGainFromSamples(locations.map((l) => ({ latitude: l.latitude, longitude: l.longitude, altitude: l.altitude, accuracy: l.verticalAccuracy })));
            if (climb != null && climb <= 20_000) metrics.elevationGainM = climb;
            if (HEATMAP_CAPTURE_TYPES.includes(typeKey)) {
              const heatmap = buildHeatmap(locations.map((l) => ({ latitude: l.latitude, longitude: l.longitude, accuracy: l.horizontalAccuracy, time: new Date(l.date).getTime() })));
              if (heatmap) metrics.heatmap = heatmap;
            }
            if (SPLIT_ACTIVITY_TYPES.includes(typeKey)) {
              const splits = splitsFromSamples(locations.map((l) => ({ latitude: l.latitude, longitude: l.longitude, accuracy: l.horizontalAccuracy, time: new Date(l.date).getTime() })), metrics.distanceKm, (new Date(w.endDate).getTime() - new Date(w.startDate).getTime()) / 1000);
              if (splits) metrics.splitsSecPerKm = splits;
            }
          } catch {
            // A route is optional detail (indoor sessions have none, and access may be declined).
          }
        }
        const start = new Date(w.startDate);
        workouts.push({
          externalId: w.uuid,
          typeKey,
          startedAt: start.toISOString(),
          durationSec: Math.round((new Date(w.endDate).getTime() - start.getTime()) / 1000),
          utcOffsetMinutes: -start.getTimezoneOffset(),
          metrics,
          sourceApp: w.sourceRevision?.source?.name,
          sourceDevice: w.device?.name ?? w.sourceRevision?.productType ?? undefined,
          route,
          savedRouteId: followed,
          recordedInAscensis: typeof tagged === 'string' ? true : undefined,
        });
      } finally {
        proxy.dispose();
      }
    }

    // ── sleep: merge "asleep" segments into nights ──
    const sleep = await hk.queryCategorySamples('HKCategoryTypeIdentifierSleepAnalysis', { limit: 0, ascending: true, filter });
    const asleep = sleep
      .filter((s) => {
        const v = Number(s.value);
        return v === hk.CategoryValueSleepAnalysis.asleepUnspecified || v === hk.CategoryValueSleepAnalysis.asleepCore || v === hk.CategoryValueSleepAnalysis.asleepDeep || v === hk.CategoryValueSleepAnalysis.asleepREM;
      })
      .map((s) => ({ id: s.uuid, start: new Date(s.startDate).getTime(), end: new Date(s.endDate).getTime(), source: s.sourceRevision?.source?.name }))
      .sort((a, b) => a.start - b.start);
    let night: { id: string; start: number; end: number; asleepMs: number; source?: string } | null = null;
    const flush = () => {
      if (night && night.asleepMs >= 20 * 60_000) {
        const start = new Date(night.start);
        workouts.push({ externalId: `sleep-${night.id}`, typeKey: 'sleep', startedAt: start.toISOString(), durationSec: Math.round(night.asleepMs / 1000), utcOffsetMinutes: -start.getTimezoneOffset(), metrics: {}, sourceApp: night.source });
      }
      night = null;
    };
    for (const seg of asleep) {
      if (night && seg.start - night.end <= SLEEP_GAP_MS && seg.source === night.source) {
        night.asleepMs += Math.max(0, seg.end - Math.max(seg.start, night.end));
        night.end = Math.max(night.end, seg.end);
      } else {
        flush();
        night = { id: seg.id, start: seg.start, end: seg.end, asleepMs: seg.end - seg.start, source: seg.source };
      }
    }
    flush();

    // ── water ──
    const water = await hk.queryQuantitySamples('HKQuantityTypeIdentifierDietaryWater', { limit: 0, ascending: true, unit: 'mL', filter });
    for (const s of water) {
      const start = new Date(s.startDate);
      if (s.quantity > 0) workouts.push({ externalId: s.uuid, typeKey: 'hydration', startedAt: start.toISOString(), durationSec: 0, utcOffsetMinutes: -start.getTimezoneOffset(), metrics: { waterMl: Math.round(s.quantity) }, sourceApp: s.sourceRevision?.source?.name });
    }

    // ── resting heart rate ──
    const resting = await hk.queryQuantitySamples('HKQuantityTypeIdentifierRestingHeartRate', { limit: 0, ascending: true, unit: 'count/min', filter });
    for (const s of resting) samples.push({ externalId: s.uuid, kind: 'resting_hr', value: Math.round(s.quantity), measuredAt: new Date(s.startDate).toISOString(), sourceApp: s.sourceRevision?.source?.name });

    // ── steps: one running total per local day ──
    // A statistics query merges iPhone and Apple Watch without counting a step twice.
    // The same id is sent on every sync; the server raises the stored total as the day grows.
    const midnight = new Date(since);
    midnight.setHours(0, 0, 0, 0);
    const days = await hk.queryStatisticsCollectionForQuantity('HKQuantityTypeIdentifierStepCount', ['cumulativeSum'], midnight, { day: 1 }, { unit: 'count', filter: { date: { startDate: midnight } } });
    for (const d of days) {
      const count = Math.round(d.sumQuantity?.quantity ?? 0);
      if (!(count > 0) || !d.startDate) continue;
      const start = new Date(d.startDate);
      const day = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
      workouts.push({ externalId: `steps-${day}`, typeKey: 'steps', startedAt: start.toISOString(), durationSec: 0, utcOffsetMinutes: -start.getTimezoneOffset(), metrics: { steps: count, label: 'Apple Health daily total' } });
    }

    return { workouts, samples };
  },

  // HealthKit hides whether read access was granted, so route access can only be "unknown".
  async routeAccess() {
    return 'unknown' as const;
  },
};
