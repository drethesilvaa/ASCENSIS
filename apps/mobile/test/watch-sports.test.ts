/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACTIVITY_TYPES, COUNTDOWN_ACTIVITY_TYPES } from '@ascensis/engine';
import { describe, expect, it } from 'vitest';
import { WATCH_SPORTS } from '../modules/ascensis-watch/sports';

const root = join(__dirname, '..');
const swift = readFileSync(join(root, 'targets/watch/Sports.swift'), 'utf8');
/** typeKey → HealthKit case name, as the watch app declares them. */
const watchSports = Object.fromEntries([...swift.matchAll(/typeKey: "([a-z_]+)".*?activityType: \.(\w+), tracksDistance: (true|false)/g)].map((m) => [m[1], { healthKit: m[2], tracksDistance: m[3] === 'true' }]));
/** HKWorkoutActivityType raw values, from the HealthKit bindings the app already uses. */
const hkSource = readFileSync(join(root, '../../node_modules/@kingstinct/react-native-healthkit/src/generated/healthkit.generated.ts'), 'utf8');
const hkEnum = hkSource.slice(hkSource.indexOf('export enum WorkoutActivityType'));
const hkRaw = (name: string) => Number(new RegExp(`\\b${name} = (\\d+)`).exec(hkEnum)?.[1]);

describe('Apple Watch sports', () => {
  it('the watch app and the phone list the same sports', () => {
    expect(Object.keys(watchSports).sort()).toEqual(Object.keys(WATCH_SPORTS).sort());
    for (const [key, sport] of Object.entries(WATCH_SPORTS)) {
      expect(watchSports[key], key).toEqual({ healthKit: sport.healthKit, tracksDistance: sport.tracksDistance });
    }
  });

  it('each is an Ascensis type that imports back from Health as itself', () => {
    for (const [key, sport] of Object.entries(WATCH_SPORTS)) {
      const type = ACTIVITY_TYPES.find((t) => t.key === key);
      expect(type, key).toBeDefined();
      expect(type!.healthKitTypes ?? [], key).toContain(sport.healthKit);
    }
  });

  it('the phone starts the watch with the right HealthKit type number', () => {
    for (const [key, sport] of Object.entries(WATCH_SPORTS)) expect(sport.raw, key).toBe(hkRaw(sport.healthKit));
  });

  it('a HealthKit type maps to one sport only, so a workout the phone starts opens as the right one', () => {
    const types = Object.values(WATCH_SPORTS).map((s) => s.healthKit);
    expect(new Set(types).size).toBe(types.length);
  });

  it('the watch counts down before the same sports as the phone', () => {
    const declared = /countdownTypeKeys: Set<String> = \[([^\]]*)\]/.exec(swift)?.[1] ?? '';
    const onWatch = [...declared.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]).sort();
    expect(onWatch).toEqual(Object.keys(WATCH_SPORTS).filter((k) => COUNTDOWN_ACTIVITY_TYPES.includes(k)).sort());
  });
});
