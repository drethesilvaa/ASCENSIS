/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACTIVITY_TYPES, COUNTDOWN_ACTIVITY_TYPES, decodePolyline, encodePolyline } from '@ascensis/engine';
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

  it('phone and both watches agree on which field sports record GPS outdoors', () => {
    const phone = Object.entries(WATCH_SPORTS).filter(([, s]) => 'outdoorTracking' in s).map(([k]) => k).sort();
    const flagged = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map((m) => m[1]).sort();
    expect(phone).toEqual(['football', 'rugby']);
    expect(flagged(swift, /typeKey: "([a-z_]+)".*outdoorTracking: true/g)).toEqual(phone);
    expect(flagged(readFileSync(join(root, 'wear/src/main/java/com/ascensis/wear/Sports.kt'), 'utf8'), /typeKey = "([a-z_]+)".*outdoorTracking = true/g)).toEqual(phone);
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

const kotlin = readFileSync(join(root, 'wear/src/main/java/com/ascensis/wear/Sports.kt'), 'utf8');
/** typeKey → Health Services and Health Connect types, as the Wear OS app declares them. */
const wearSports: Record<string, { stringName: string; exerciseType: string; healthConnect: string; tracksDistance: boolean }> = Object.fromEntries(
  [...kotlin.matchAll(/typeKey = "([a-z_]+)", name = R\.string\.(\w+), exerciseType = ExerciseType\.(\w+), healthConnect = "(\w+)", tracksDistance = (true|false)/g)].map((m) => [
    m[1],
    { stringName: m[2], exerciseType: m[3], healthConnect: m[4], tracksDistance: m[5] === 'true' },
  ]),
);
/** Health Connect exercise types, from the Health Connect bindings the app reads with. */
const hcSource = readFileSync(join(root, '../../node_modules/react-native-health-connect/src/constants.ts'), 'utf8');
const hcTypes = new Set([...hcSource.slice(hcSource.indexOf('export const ExerciseType')).split('} as const')[0]!.matchAll(/^\s+([A-Z_]+): \d+,/gm)].map((m) => m[1]));
/** Types the phone module knows how to write (HealthConnectWriter.EXERCISE_TYPES). */
const writer = readFileSync(join(root, 'modules/ascensis-watch/android/src/main/java/com/ascensis/watch/HealthConnectWriter.kt'), 'utf8');
const writable = new Set([...writer.matchAll(/"(\w+)" to ExerciseSessionRecord\.EXERCISE_TYPE_(\w+)/g)].filter((m) => m[1] === m[2]).map((m) => m[1]));
/** What the Health Connect import would make of a type without the Ascensis tag (services/health/types.ts typeKeyFor). */
const untagged = (hc: string) => ACTIVITY_TYPES.find((t) => t.category !== 'lifestyle' && t.healthConnectTypes?.includes(hc))?.key ?? 'other_sport';
/** Sports the engine has no Health Connect type for: only the tag brings them back as themselves. */
const TAG_ONLY: Record<string, string> = { mobility: 'stretching' };
const strings = (dir: string) => readFileSync(join(root, `wear/src/main/res/${dir}/strings.xml`), 'utf8');

describe('Wear OS sports', () => {
  it('the watch app and the phone list the same sports', () => {
    expect(Object.keys(wearSports).sort()).toEqual(Object.keys(WATCH_SPORTS).sort());
    for (const [key, sport] of Object.entries(WATCH_SPORTS)) {
      expect({ healthConnect: wearSports[key]!.healthConnect, tracksDistance: wearSports[key]!.tracksDistance }, key).toEqual({ healthConnect: sport.healthConnect, tracksDistance: sport.tracksDistance });
    }
  });

  it("each is saved as one of the engine's Health Connect types for that sport", () => {
    for (const [key, sport] of Object.entries(WATCH_SPORTS)) {
      const type = ACTIVITY_TYPES.find((t) => t.key === key)!;
      if (key in TAG_ONLY) {
        expect(type.healthConnectTypes ?? [], key).not.toContain(sport.healthConnect);
        continue;
      }
      expect(type.healthConnectTypes ?? [], key).toContain(sport.healthConnect);
    }
  });

  it('a sport the engine cannot tell apart by type alone is the documented exception', () => {
    // Without the tag, mobility would come back as stretching; every other sport comes back as itself.
    for (const [key, sport] of Object.entries(WATCH_SPORTS)) expect(untagged(sport.healthConnect), key).toBe(TAG_ONLY[key] ?? key);
  });

  it('the phone writes each as a real Health Connect type', () => {
    for (const [key, sport] of Object.entries(WATCH_SPORTS)) {
      expect(hcTypes.has(sport.healthConnect), key).toBe(true);
      expect(writable.has(sport.healthConnect), key).toBe(true);
    }
  });

  it('the watch records with the Health Services type of the same name', () => {
    // Health Services calls Health Connect's OTHER_WORKOUT just WORKOUT.
    const rename: Record<string, string> = { OTHER_WORKOUT: 'WORKOUT' };
    for (const [key, sport] of Object.entries(wearSports)) expect(sport.exerciseType, key).toBe(rename[sport.healthConnect] ?? sport.healthConnect);
  });

  it('a Health Connect type maps to one sport only', () => {
    const types = Object.values(WATCH_SPORTS).map((s) => s.healthConnect);
    expect(new Set(types).size).toBe(types.length);
  });

  it('the Ascensis tag the phone writes is the one the import reads', () => {
    const provider = readFileSync(join(root, 'src/services/health/provider.android.ts'), 'utf8');
    const pattern = new RegExp(/const WEAR_TAG = \/(.+)\/;/.exec(provider)![1]!);
    const prefix = /TAG_PREFIX = "([^"]+)"/.exec(writer)![1];
    for (const key of Object.keys(WATCH_SPORTS)) expect(pattern.exec(`${prefix}${key}:3f2a`)?.[1], key).toBe(key);
  });

  it('every sport has a name on the watch in English and Portuguese', () => {
    for (const [key, sport] of Object.entries(wearSports)) {
      for (const dir of ['values', 'values-pt']) expect(strings(dir), `${key} ${dir}`).toContain(`<string name="${sport.stringName}">`);
    }
  });
});

describe('Wear OS countdown', () => {
  it('counts down for the same sports as the engine and the Apple Watch', () => {
    const declared = /countdownTypeKeys: Set<String> = setOf\(([^)]*)\)/.exec(kotlin)?.[1] ?? '';
    const onWear = [...declared.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]).sort();
    expect(onWear).toEqual(Object.keys(WATCH_SPORTS).filter((k) => COUNTDOWN_ACTIVITY_TYPES.includes(k)).sort());
  });
});

describe('live route from the watch', () => {
  // wear/src/test/.../PolylineTest.kt pins the Wear OS encoder to this string, and the Apple Watch
  // encoder was checked against it too; here it is pinned to the engine the phone decodes with.
  const pinned = readFileSync(join(root, 'wear/src/test/java/com/ascensis/wear/PolylineTest.kt'), 'utf8');
  const points = [...pinned.slice(pinned.indexOf('listOf(')).matchAll(/(-?[\d.]+) to (-?[\d.]+)/g)].map((m) => ({ latitude: Number(m[1]), longitude: Number(m[2]) }));
  const expected = /assertEquals\("([^"]+)"/.exec(pinned)?.[1];

  it('the watch encoders produce what the engine produces', () => {
    expect(points).toHaveLength(8);
    expect(encodePolyline(points)).toBe(expected);
  });

  it('the phone decodes it back to the points, to 1e-5 degrees', () => {
    const decoded = decodePolyline(expected ?? '') ?? [];
    expect(decoded).toHaveLength(points.length);
    decoded.forEach((p, i) => {
      expect(Math.abs(p.latitude - points[i]!.latitude)).toBeLessThanOrEqual(0.000005 + 1e-12);
      expect(Math.abs(p.longitude - points[i]!.longitude)).toBeLessThanOrEqual(0.000005 + 1e-12);
    });
  });

  it('both watch apps send the route with their metrics', () => {
    expect(readFileSync(join(root, 'wear/src/main/java/com/ascensis/wear/ExerciseService.kt'), 'utf8')).toContain('body.put("route", encodePolyline(ui.route))');
    expect(readFileSync(join(root, 'targets/watch/WorkoutManager.swift'), 'utf8')).toContain('message["route"] = encodePolyline(route)');
  });
});

describe('saved routes on Wear OS', () => {
  const routesKt = readFileSync(join(root, 'wear/src/main/java/com/ascensis/wear/Routes.kt'), 'utf8');
  const routesSwift = readFileSync(join(root, 'targets/watch/Routes.swift'), 'utf8');
  const startScreen = readFileSync(join(root, 'src/app/(app)/start.tsx'), 'utf8');
  const provider = readFileSync(join(root, 'src/services/health/provider.android.ts'), 'utf8');
  const list = (text: string | undefined) => [...(text ?? '').matchAll(/"([a-z_]+)"|'([a-z_]+)'/g)].map((m) => m[1] ?? m[2]).sort();

  it('the phone and both watches agree on which sports share routes', () => {
    const phone = list(/const FOOT = \[([^\]]*)\]/.exec(startScreen)?.[1]);
    expect(phone.length).toBeGreaterThan(1);
    expect(list(/footSports = setOf\(([^)]*)\)/.exec(routesKt)?.[1])).toEqual(phone);
    expect(list(/footSports: Set<String> = \[([^\]]*)\]/.exec(routesSwift)?.[1])).toEqual(phone);
  });

  it('a session that followed a route is tagged the way the import reads it', () => {
    // HealthConnectWriter: the session's clientRecordId is "ascensis-watch:<typeKey>:<sessionId>" + ":route:<routeId>".
    expect(writer).toContain('val tag = "$TAG_PREFIX$typeKey:$sessionId"');
    expect(writer).toContain('?.let { ":route:$it" }');
    const source = /const WEAR_ROUTE_TAG = \/(.+)\/i;/.exec(provider)?.[1];
    expect(source).toBeDefined();
    const tag = new RegExp(source!, 'i');
    const routeId = '7d8f1c1e-1234-4abc-8def-0123456789ab';
    const sessionId = 'c0ffee00-1111-4222-8333-444455556666';
    expect(tag.exec(`ascensis-watch:running:${sessionId}:route:${routeId}`)?.[1]).toBe(routeId);
    // Other records of the same workout, and sessions without a route, are not attempts.
    expect(tag.exec(`ascensis-watch:running:${sessionId}`)).toBeNull();
    expect(tag.exec(`ascensis-watch:running:${sessionId}:hr:0`)).toBeNull();
    expect(tag.exec(`ascensis-watch:running:${sessionId}:route:not-a-uuid`)).toBeNull();
  });

  it('the phone starts the watch with the route and keeps the routes in sync', () => {
    const module = readFileSync(join(root, 'modules/ascensis-watch/android/src/main/java/com/ascensis/watch/AscensisWatchModule.kt'), 'utf8');
    expect(module).toContain('AsyncFunction("start") { typeKey: String, outdoor: Boolean, routeId: String?');
    expect(module).toContain('Function("syncRoutes")');
    const center = readFileSync(join(root, 'modules/ascensis-watch/android/src/main/java/com/ascensis/watch/WearSessionCenter.kt'), 'utf8');
    expect(center).toContain('appendQueryParameter("route", routeId)');
    const activity = readFileSync(join(root, 'wear/src/main/java/com/ascensis/wear/MainActivity.kt'), 'utf8');
    expect(activity).toContain('uri.getQueryParameter("route")');
    // Same data item path on both ends.
    expect(readFileSync(join(root, 'modules/ascensis-watch/android/src/main/java/com/ascensis/watch/WearProtocol.kt'), 'utf8')).toContain('ROUTES = "/ascensis/routes"');
    expect(readFileSync(join(root, 'wear/src/main/java/com/ascensis/wear/PhoneLink.kt'), 'utf8')).toContain('ROUTES = "/ascensis/routes"');
    expect(readFileSync(join(root, 'wear/src/main/AndroidManifest.xml'), 'utf8')).toContain('android:path="/ascensis/routes"');
  });
});
