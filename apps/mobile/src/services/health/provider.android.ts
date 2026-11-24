import { correctedPlatformType, ROUTE_ACTIVITY_TYPES, routeFromSamples } from '@ascensis/engine';
import type * as HealthConnect from 'react-native-health-connect';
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

const RECORDS = ['ExerciseSession', 'SleepSession', 'Hydration', 'RestingHeartRate', 'HeartRateVariabilityRmssd', 'Distance', 'Steps', 'HeartRate'] as const;

const offsetMinutes = (zone?: { totalSeconds: number }, at?: string): number => (zone ? Math.round(zone.totalSeconds / 60) : -new Date(at ?? Date.now()).getTimezoneOffset());

/** Health Connect (Android), read-only. */
export const healthProvider: HealthProvider = {
  key: 'health_connect',
  name: 'Health Connect',
  reads: ['Exercise sessions', 'Sleep', 'Steps', 'Resting heart rate', 'Heart-rate variability', 'Water', 'Exercise heart rate and distance', 'Exercise routes (GPS)'],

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
    const scopes = granted.map((p) => p.recordType);
    // Exercise sessions are the minimum that makes a sync worthwhile.
    return { granted: scopes.includes('ExerciseSession'), scopes };
  },

  async read(since: Date): Promise<HealthReadResult> {
    const hc = load();
    if (!hc) return { workouts: [], samples: [] };
    await hc.initialize();
    const granted = new Set((await hc.getGrantedPermissions()).map((p) => p.recordType));
    const range = { operator: 'between' as const, startTime: since.toISOString(), endTime: new Date().toISOString() };
    const workouts: HealthWorkout[] = [];
    const samples: HealthSample[] = [];
    const typeNames = new Map(Object.entries(hc.ExerciseType).map(([name, value]) => [value as number, name]));

    if (granted.has('ExerciseSession')) {
      const { records } = await hc.readRecords('ExerciseSession', { timeRangeFilter: range, ascendingOrder: true, pageSize: 500 });
      for (const r of records) {
        const id = r.metadata?.id;
        if (!id) continue;
        const { typeKey, label } = typeKeyFor('healthConnect', correctedPlatformType(typeNames.get(r.exerciseType) ?? 'OTHER_WORKOUT', r.metadata?.dataOrigin));
        const metrics: HealthWorkout['metrics'] = {};
        if (label ?? r.title) metrics.label = (r.title ?? label)?.slice(0, 80);
        const session = { operator: 'between' as const, startTime: r.startTime, endTime: r.endTime };
        const dataOriginFilter = r.metadata?.dataOrigin ? [r.metadata.dataOrigin] : undefined;
        try {
          if (granted.has('Distance')) {
            const d = await hc.aggregateRecord({ recordType: 'Distance', timeRangeFilter: session, dataOriginFilter });
            if (d.DISTANCE?.inKilometers > 0) metrics.distanceKm = Math.round(d.DISTANCE.inKilometers * 1000) / 1000;
          }
          if (granted.has('HeartRate')) {
            const hr = await hc.aggregateRecord({ recordType: 'HeartRate', timeRangeFilter: session, dataOriginFilter });
            if (hr.BPM_AVG > 0) metrics.avgHeartRate = Math.round(hr.BPM_AVG);
            if (hr.BPM_MAX > 0) metrics.maxHeartRate = Math.round(hr.BPM_MAX);
          }
        } catch {
          // Distance and heart rate are optional detail.
        }
        // With route access granted, Health Connect returns the route inline; otherwise it is left out.
        const points = ROUTE_ACTIVITY_TYPES.includes(typeKey) ? r.exerciseRoute?.route ?? [] : [];
        // Lengths arrive as { inMeters, … } maps at runtime, whatever the typings say.
        const route = points.length ? routeFromSamples(points.map((p) => ({ latitude: p.latitude, longitude: p.longitude, accuracy: (p.horizontalAccuracy as { inMeters?: number } | undefined)?.inMeters }))) ?? undefined : undefined;
        workouts.push({
          externalId: id,
          typeKey,
          startedAt: r.startTime,
          durationSec: Math.round((Date.parse(r.endTime) - Date.parse(r.startTime)) / 1000),
          utcOffsetMinutes: offsetMinutes(r.startZoneOffset, r.startTime),
          metrics,
          sourceApp: r.metadata?.dataOrigin,
          sourceDevice: [r.metadata?.device?.manufacturer, r.metadata?.device?.model].filter(Boolean).join(' ') || undefined,
          route,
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

    // Steps are not exercise sessions: phones and watches commonly publish
    // them as standalone interval records. Keep them separate from workouts
    // so we never pretend that a step total was a run or a walk session.
    if (granted.has('Steps')) {
      const { records } = await hc.readRecords('Steps', { timeRangeFilter: range, ascendingOrder: true, pageSize: 1000 });
      const daily = new Map<string, { count: number; startedAt: string; source?: string }>();
      for (const r of records) {
        const id = r.metadata?.id;
        if (!id || !Number.isFinite(r.count) || r.count <= 0) continue;
        const day = r.startTime.slice(0, 10);
        const current = daily.get(day);
        if (current) current.count += r.count;
        else daily.set(day, { count: r.count, startedAt: r.startTime, source: r.metadata?.dataOrigin });
      }
      for (const [day, value] of daily) {
        workouts.push({
          externalId: `steps-${day}-${value.source ?? 'health-connect'}`,
          typeKey: 'steps',
          startedAt: value.startedAt,
          durationSec: 0,
          utcOffsetMinutes: offsetMinutes(undefined, value.startedAt),
          metrics: { steps: Math.round(value.count), label: 'Health Connect daily total' },
          sourceApp: value.source,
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
    load()?.openHealthConnectSettings();
  },

  async routeAccess() {
    const hc = load();
    if (!hc) return 'unknown';
    try {
      await hc.initialize();
      return (await hc.getGrantedPermissions()).some((p) => p.recordType === 'ExerciseRoute') ? 'granted' : 'denied';
    } catch {
      return 'unknown';
    }
  },
};
