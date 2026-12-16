import { ACTIVITY_TYPES, buildHeatmap, correctedPlatformType, downsampleHeartRate, elevationGainFromSamples, HEATMAP_CAPTURE_TYPES, ROUTE_ACTIVITY_TYPES, routeFromSamples, sourceAppName, SPLIT_ACTIVITY_TYPES, splitsFromSamples } from '@ascensis/engine';
import type * as HealthConnect from 'react-native-health-connect';
import { Linking } from 'react-native';
import { getSecret, setSecret } from '@/api/storage';
import { requestWearWriteAccess, watch, WEAR_WRITE_RECORDS } from '../../../modules/ascensis-watch';
import { NOT_IN_BUILD, typeKeyFor, type HealthProvider, type HealthReadResult, type HealthSample, type HealthWorkout } from './types';

type HC = typeof HealthConnect;

function load(): HC | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-health-connect') as HC;
  } catch {
    return null;
  }
}

const RECORDS = ['ExerciseSession', 'SleepSession', 'Hydration', 'RestingHeartRate', 'HeartRateVariabilityRmssd', 'Distance', 'Steps', 'HeartRate', 'ActiveCaloriesBurned', 'ElevationGained'] as const;

/** Record types the permission screen last asked for: tells an update that reads a new type (steps) to ask once. */
const ASKED_KEY = 'ascensis.healthConnect.askedTypes';

/** Wear OS workouts the phone saved say which Ascensis type they are: `ascensis-watch:<typeKey>:<sessionId>`. */
const WEAR_TAG = /^ascensis-watch:([a-z_]+):/;
/** The saved route a Wear OS session followed: its session record's tag ends in `:route:<uuid>`. */
const WEAR_ROUTE_TAG = /^ascensis-watch:[a-z_]+:[^:]+:route:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
const followedRoute = (clientRecordId?: string): string | undefined => (clientRecordId && WEAR_ROUTE_TAG.exec(clientRecordId)?.[1]) || undefined;
const taggedType = (clientRecordId?: string): string | undefined => {
  const key = clientRecordId && WEAR_TAG.exec(clientRecordId)?.[1];
  return key && ACTIVITY_TYPES.some((t) => t.key === key) ? key : undefined;
};

/** Write access matters only with the Ascensis Wear OS app installed, which saves its workouts through this phone. */
const wantsWearWrites = () => watch.availability().installed;
const WEAR_ASKED_KEY = 'ascensis.healthConnect.askedWearWrite';

const offsetMinutes = (zone?: { totalSeconds: number }, at?: string): number => (zone ? Math.round(zone.totalSeconds / 60) : -new Date(at ?? Date.now()).getTimezoneOffset());

type Span = { startTime: string; endTime: string };

/** How much of `piece` (0–1) lies inside `session`. A zero-length piece counts whole. */
const shareInside = (piece: Span, session: Span): number => {
  const start = Date.parse(piece.startTime);
  const end = Date.parse(piece.endTime);
  const inside = Math.min(end, Date.parse(session.endTime)) - Math.max(start, Date.parse(session.startTime));
  return end > start ? Math.max(0, Math.min(1, inside / (end - start))) : 1;
};

/**
 * A session's moving time: start to end minus its pause segments, matching the time the watch
 * or app showed (and a workout recorded live in Ascensis). Sources that write no pauses keep
 * the full span.
 */
const activeSeconds = (session: Span & { segments?: (Span & { segmentType: number })[] }, pauseType: number): number => {
  const total = (Date.parse(session.endTime) - Date.parse(session.startTime)) / 1000;
  const paused = (session.segments ?? [])
    .filter((s) => s.segmentType === pauseType)
    .reduce((sum, s) => sum + shareInside(s, session) * Math.max(0, Date.parse(s.endTime) - Date.parse(s.startTime)) / 1000, 0);
  return Math.round(Math.max(total - paused, Math.min(total, 1)));
};

/** Health Connect (Android), read-only. */
export const healthProvider: HealthProvider = {
  key: 'health_connect',
  name: 'Health Connect',
  reads: ['Exercise sessions', 'Sleep', 'Steps', 'Resting heart rate', 'Heart-rate variability', 'Water', 'Exercise heart rate, distance and calories', 'Exercise routes (GPS)', 'Elevation gained'],

  async availability() {
    const hc = load();
    if (!hc) return { available: false, reason: NOT_IN_BUILD };
    try {
      const status = await hc.getSdkStatus();
      if (status === hc.SdkAvailabilityStatus.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) return { available: false, reason: 'Health Connect needs to be installed or updated from the Play Store.' };
      if (status !== hc.SdkAvailabilityStatus.SDK_AVAILABLE) return { available: false, reason: 'Health Connect is not available on this device.' };
      return (await hc.initialize()) ? { available: true } : { available: false, reason: 'Health Connect could not be started.' };
    } catch {
      return { available: false, reason: NOT_IN_BUILD };
    }
  },

  async requestPermissions() {
    const hc = load();
    if (!hc) return { granted: false, scopes: [] };
    await hc.initialize();
    // Background access lets the daily sync read while the app is closed (Android 14+; ignored on older versions).
    const base = [
      ...RECORDS.map((recordType) => ({ accessType: 'read' as const, recordType })),
      { accessType: 'read' as const, recordType: 'BackgroundAccessPermission' as const },
    ];
    // Routes other apps (Strava, Garmin…) recorded. Optional: declining keeps everything else working.
    // Builds older than route support reject the route permission outright, so ask again without it.
    const granted = await hc
      .requestPermission([...base, { accessType: 'read' as const, recordType: 'ExerciseRoute' as const }])
      .catch(() => hc.requestPermission(base));
    await setSecret(ASKED_KEY, JSON.stringify(RECORDS)).catch(() => undefined);
    if (wantsWearWrites()) {
      await requestWearWriteAccess();
      await setSecret(WEAR_ASKED_KEY, '1').catch(() => undefined);
    }
    const scopes = granted.filter((p) => p.accessType === 'read').map((p) => p.recordType);
    // Exercise sessions are the minimum that makes a sync worthwhile.
    return { granted: scopes.includes('ExerciseSession'), scopes };
  },

  async hasUnaskedTypes() {
    const hc = load();
    if (!hc) return false;
    if (wantsWearWrites() && (await getSecret(WEAR_ASKED_KEY).catch(() => null)) !== '1') {
      await hc.initialize();
      const writes = new Set((await hc.getGrantedPermissions()).filter((p) => p.accessType === 'write').map((p) => p.recordType));
      if (!WEAR_WRITE_RECORDS.every((r) => writes.has(r))) return true;
    }
    const asked = await getSecret(ASKED_KEY).catch(() => null);
    const askedTypes = new Set<string>(asked ? (JSON.parse(asked) as string[]) : []);
    if (RECORDS.every((r) => askedTypes.has(r))) return false;
    // Builds before this list was saved: only ask when a type is actually missing, so a full grant is not asked again.
    await hc.initialize();
    const granted = new Set((await hc.getGrantedPermissions()).filter((p) => p.accessType === 'read').map((p) => p.recordType));
    const missing = RECORDS.some((r) => !askedTypes.has(r) && !granted.has(r));
    if (!missing) await setSecret(ASKED_KEY, JSON.stringify(RECORDS)).catch(() => undefined);
    return missing;
  },

  async read(since: Date): Promise<HealthReadResult> {
    const hc = load();
    if (!hc) return { workouts: [], samples: [] };
    await hc.initialize();
    const granted = new Set((await hc.getGrantedPermissions()).filter((p) => p.accessType === 'read').map((p) => p.recordType));
    const range = { operator: 'between' as const, startTime: since.toISOString(), endTime: new Date().toISOString() };
    const workouts: HealthWorkout[] = [];
    const samples: HealthSample[] = [];
    const typeNames = new Map(Object.entries(hc.ExerciseType).map(([name, value]) => [value as number, name]));

    if (granted.has('ExerciseSession')) {
      const { records } = await hc.readRecords('ExerciseSession', { timeRangeFilter: range, ascendingOrder: true, pageSize: 500 });
      for (const r of records) {
        const id = r.metadata?.id;
        if (!id) continue;
        // Strava writes a duplicate workout to Health Connect. Do not import
        // that copy when syncing health data into Ascensis.
        const sourceApp = r.metadata?.dataOrigin;
        if (typeof sourceApp === 'string' && sourceApp.toLowerCase().includes('strava')) continue;
        // Workouts recorded by the Ascensis Wear OS app say which Ascensis type they are (several share a Health Connect type).
        const tagged = taggedType(r.metadata?.clientRecordId);
        const { typeKey, label } = tagged ? { typeKey: tagged, label: undefined } : typeKeyFor('healthConnect', correctedPlatformType(typeNames.get(r.exerciseType) ?? 'OTHER_WORKOUT', r.metadata?.dataOrigin));
        const metrics: HealthWorkout['metrics'] = {};
        if (label ?? r.title) metrics.label = (r.title ?? label)?.slice(0, 80);
        const session = { operator: 'between' as const, startTime: r.startTime, endTime: r.endTime };
        const dataOriginFilter = r.metadata?.dataOrigin ? [r.metadata.dataOrigin] : undefined;
        try {
          if (granted.has('Distance')) {
            const d = await hc.aggregateRecord({ recordType: 'Distance', timeRangeFilter: session, dataOriginFilter });
            let km = d.DISTANCE?.inKilometers ?? 0;
            // Health Connect aggregates distance only from apps in its data-priority list, so a source
            // missing from it (often Ascensis's own watch workouts) aggregates to 0. Sum the session's
            // own records instead, counting the share of each that falls inside the session.
            if (!(km > 0)) {
              const { records: pieces } = await hc.readRecords('Distance', { timeRangeFilter: session, dataOriginFilter });
              km = pieces.reduce((sum, p) => sum + (p.distance?.inKilometers ?? 0) * shareInside(p, r), 0);
            }
            if (km > 0) metrics.distanceKm = Math.round(km * 1000) / 1000;
          }
          if (granted.has('HeartRate')) {
            const hr = await hc.aggregateRecord({ recordType: 'HeartRate', timeRangeFilter: session, dataOriginFilter });
            if (hr.BPM_AVG > 0) metrics.avgHeartRate = Math.round(hr.BPM_AVG);
            if (hr.BPM_MAX > 0) metrics.maxHeartRate = Math.round(hr.BPM_MAX);
            // The beats themselves, averaged into a short series for the curve and the time in each zone.
            if (hr.BPM_AVG > 0) {
              const beats: { timeMs: number; bpm: number }[] = [];
              let pageToken: string | undefined;
              for (let page = 0; page < 6; page += 1) {
                const read = await hc.readRecords('HeartRate', { timeRangeFilter: session, dataOriginFilter, pageSize: 1000, pageToken });
                for (const rec of read.records) for (const s of rec.samples ?? []) beats.push({ timeMs: Date.parse(s.time), bpm: s.beatsPerMinute });
                pageToken = read.pageToken;
                if (!pageToken) break;
              }
              const series = downsampleHeartRate(beats, Date.parse(r.startTime), (Date.parse(r.endTime) - Date.parse(r.startTime)) / 1000);
              if (series.length >= 3) metrics.hrSeries = series;
            }
          }
        } catch {
          // Distance and heart rate are optional detail.
        }
        try {
          if (granted.has('ActiveCaloriesBurned')) {
            let kcal = (await hc.aggregateRecord({ recordType: 'ActiveCaloriesBurned', timeRangeFilter: session, dataOriginFilter })).ACTIVE_CALORIES_TOTAL?.inKilocalories ?? 0;
            // As with distance: sources outside the data-priority list aggregate to 0.
            if (!(kcal > 0)) {
              const { records: pieces } = await hc.readRecords('ActiveCaloriesBurned', { timeRangeFilter: session, dataOriginFilter });
              kcal = pieces.reduce((sum, p) => sum + (p.energy?.inKilocalories ?? 0) * shareInside(p, r), 0);
            }
            if (kcal > 0 && kcal <= 20_000) metrics.caloriesKcal = Math.round(kcal);
          }
        } catch {
          // Energy is optional detail.
        }
        // The climb the recording app measured (Garmin and others write it, often with no route).
        try {
          if (granted.has('ElevationGained')) {
            let climb = (await hc.aggregateRecord({ recordType: 'ElevationGained', timeRangeFilter: session, dataOriginFilter })).ELEVATION_GAINED_TOTAL?.inMeters ?? 0;
            // As with distance: sources outside the data-priority list aggregate to 0.
            if (!(climb > 0)) {
              const { records: pieces } = await hc.readRecords('ElevationGained', { timeRangeFilter: session, dataOriginFilter });
              climb = pieces.reduce((sum, p) => sum + (p.elevation?.inMeters ?? 0) * shareInside(p, r), 0);
            }
            if (climb > 0 && climb <= 20_000) metrics.elevationGainM = Math.round(climb);
          }
        } catch {
          // Climb is optional detail.
        }
        // With route access granted, Health Connect returns the route inline; otherwise it is left out.
        const points = ROUTE_ACTIVITY_TYPES.includes(typeKey) ? r.exerciseRoute?.route ?? [] : [];
        // Lengths arrive as { inMeters, … } maps at runtime, whatever the typings say.
        const route = points.length ? routeFromSamples(points.map((p) => ({ latitude: p.latitude, longitude: p.longitude, accuracy: (p.horizontalAccuracy as { inMeters?: number } | undefined)?.inMeters }))) ?? undefined : undefined;
        // Climb from the route's altitudes (Health Connect keeps them with each point), as Apple Health imports do without a barometer figure.
        if (points.length && !metrics.elevationGainM) {
          const meters = (v: unknown) => (v as { inMeters?: number } | undefined)?.inMeters;
          const climb = elevationGainFromSamples(points.map((p) => ({ latitude: p.latitude, longitude: p.longitude, altitude: meters(p.altitude), accuracy: meters(p.verticalAccuracy) ?? meters(p.horizontalAccuracy) })));
          if (climb != null && climb <= 20_000) metrics.elevationGainM = climb;
        }
        if (points.length && SPLIT_ACTIVITY_TYPES.includes(typeKey)) {
          const splits = splitsFromSamples(points.map((p) => ({ latitude: p.latitude, longitude: p.longitude, accuracy: (p.horizontalAccuracy as { inMeters?: number } | undefined)?.inMeters, time: Date.parse(p.time) })), metrics.distanceKm, (Date.parse(r.endTime) - Date.parse(r.startTime)) / 1000);
          if (splits) metrics.splitsSecPerKm = splits;
        }
        if (points.length && HEATMAP_CAPTURE_TYPES.includes(typeKey)) {
          const heatmap = buildHeatmap(points.map((p) => ({ latitude: p.latitude, longitude: p.longitude, accuracy: (p.horizontalAccuracy as { inMeters?: number } | undefined)?.inMeters, time: Date.parse(p.time) })));
          if (heatmap) metrics.heatmap = heatmap;
        }
        workouts.push({
          externalId: id,
          typeKey,
          startedAt: r.startTime,
          durationSec: activeSeconds(r, hc.ExerciseSegmentType.PAUSE),
          utcOffsetMinutes: offsetMinutes(r.startZoneOffset, r.startTime),
          metrics,
          sourceApp: r.metadata?.dataOrigin,
          sourceDevice: [r.metadata?.device?.manufacturer, r.metadata?.device?.model].filter(Boolean).join(' ') || undefined,
          route,
          // A Wear OS session that followed a saved route counts as an attempt at it.
          savedRouteId: followedRoute(r.metadata?.clientRecordId),
          recordedInAscensis: tagged ? true : undefined,
        });
      }
    }

    if (granted.has('SleepSession')) {
      const { records } = await hc.readRecords('SleepSession', { timeRangeFilter: range, ascendingOrder: true, pageSize: 500 });
      for (const r of records) {
        if (!r.metadata?.id) continue;
        workouts.push({ externalId: r.metadata.id, typeKey: 'sleep', startedAt: r.startTime, durationSec: Math.round((Date.parse(r.endTime) - Date.parse(r.startTime)) / 1000), utcOffsetMinutes: offsetMinutes(undefined, r.startTime), metrics: {}, sourceApp: r.metadata.dataOrigin });
      }
    }

    if (granted.has('Hydration')) {
      const { records } = await hc.readRecords('Hydration', { timeRangeFilter: range, ascendingOrder: true, pageSize: 1000 });
      for (const r of records) {
        const ml = Math.round(r.volume.inMilliliters);
        if (r.metadata?.id && ml > 0) workouts.push({ externalId: r.metadata.id, typeKey: 'hydration', startedAt: r.startTime, durationSec: 0, utcOffsetMinutes: offsetMinutes(undefined, r.startTime), metrics: { waterMl: ml }, sourceApp: r.metadata.dataOrigin });
      }
    }

    // Steps are not exercise sessions: keep them as one running total per
    // local day, never as a run or a walk. Health Connect's daily aggregate
    // merges phone and watch without double counting and is not limited by
    // page size. The same id is sent on every sync and the server raises the
    // stored total as the day grows.
    if (granted.has('Steps')) {
      const midnight = new Date(since);
      midnight.setHours(0, 0, 0, 0);
      const days = await hc.aggregateGroupByPeriod({
        recordType: 'Steps',
        timeRangeFilter: { operator: 'between', startTime: midnight.toISOString(), endTime: new Date().toISOString() },
        timeRangeSlicer: { period: 'DAYS', length: 1 },
      });
      for (const d of days) {
        const count = Math.round(d.result.COUNT_TOTAL ?? 0);
        // Buckets are device-local times without a zone, e.g. "2026-11-25T00:00".
        const day = d.startTime.slice(0, 10);
        if (!(count > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
        const [y, m, dd] = day.split('-').map(Number);
        const start = new Date(y!, m! - 1, dd!);
        workouts.push({
          externalId: `steps-${day}`,
          typeKey: 'steps',
          startedAt: start.toISOString(),
          durationSec: 0,
          utcOffsetMinutes: -start.getTimezoneOffset(),
          metrics: { steps: count, label: 'Health Connect daily total' },
        });
      }
    }

    if (granted.has('RestingHeartRate')) {
      const { records } = await hc.readRecords('RestingHeartRate', { timeRangeFilter: range, ascendingOrder: true, pageSize: 1000 });
      for (const r of records) if (r.metadata?.id) samples.push({ externalId: r.metadata.id, kind: 'resting_hr', value: Math.round(r.beatsPerMinute), measuredAt: r.time, sourceApp: r.metadata.dataOrigin });
    }

    if (granted.has('HeartRateVariabilityRmssd')) {
      const { records } = await hc.readRecords('HeartRateVariabilityRmssd', { timeRangeFilter: range, ascendingOrder: true, pageSize: 1000 });
      for (const r of records) if (r.metadata?.id) samples.push({ externalId: r.metadata.id, kind: 'hrv_rmssd', value: Math.round(r.heartRateVariabilityMillis * 10) / 10, measuredAt: r.time, sourceApp: r.metadata.dataOrigin });
    }

    return { workouts, samples };
  },

  openSettings() {
    // Before Android 14 Health Connect is a separate app: with it missing or outdated, opening its
    // settings throws natively (ActivityNotFoundException) and crashes the app. Send those users to the Play Store.
    const hc = load();
    if (!hc) return;
    void hc
      .getSdkStatus()
      .then((status) => {
        if (status === hc.SdkAvailabilityStatus.SDK_AVAILABLE) hc.openHealthConnectSettings();
        else return openHealthConnectStore();
      })
      .catch(() => openHealthConnectStore());
  },

  async check() {
    const hc = load();
    if (!hc) throw new Error(NOT_IN_BUILD);
    await hc.initialize();
    const allowed = (await hc.getGrantedPermissions()).some((p) => p.accessType === 'read' && p.recordType === 'ExerciseSession');
    if (!allowed) return { exerciseAllowed: false, workouts: 0, sources: [] };
    const now = new Date();
    const { records } = await hc.readRecords('ExerciseSession', {
      timeRangeFilter: { operator: 'between', startTime: new Date(now.getTime() - 30 * 86_400_000).toISOString(), endTime: now.toISOString() },
      ascendingOrder: false,
      pageSize: 500,
    });
    const sources = new Set<string>();
    for (const r of records) {
      const name = sourceAppName(r.metadata?.dataOrigin);
      if (name) sources.add(name);
    }
    return { exerciseAllowed: true, workouts: records.length, sources: [...sources], newest: records[0]?.startTime };
  },

  async heartRateAccess() {
    const hc = load();
    if (!hc) return null;
    try {
      await hc.initialize();
      const granted = await hc.getGrantedPermissions();
      const has = (accessType: 'read' | 'write') => granted.some((p) => p.accessType === accessType && p.recordType === 'HeartRate');
      return { read: has('read'), write: has('write') };
    } catch {
      return null;
    }
  },

  async routeAccess() {
    const hc = load();
    if (!hc) return 'unknown';
    try {
      await hc.initialize();
      return (await hc.getGrantedPermissions()).some((p) => p.accessType === 'read' && p.recordType === 'ExerciseRoute') ? 'granted' : 'denied';
    } catch {
      return 'unknown';
    }
  },
};

const HEALTH_CONNECT_PACKAGE = 'com.google.android.apps.healthdata';

function openHealthConnectStore() {
  return Linking.openURL(`market://details?id=${HEALTH_CONNECT_PACKAGE}`).catch(() =>
    Linking.openURL(`https://play.google.com/store/apps/details?id=${HEALTH_CONNECT_PACKAGE}`).catch(() => undefined),
  );
}
