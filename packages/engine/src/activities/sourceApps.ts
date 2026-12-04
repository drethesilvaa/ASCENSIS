/**
 * The apps behind imported records.
 *
 * Health Connect names the app that wrote a record by its Android package
 * (`com.garmin.android.apps.connectmobile`); Apple Health gives a display name
 * already ("Strava"). The raw value is stored as it came, for tracing, and
 * turned into a name the athlete recognises wherever it is shown.
 */
import { ACTIVITY_TYPES } from '../config/activities.js';

const KNOWN_APPS: Record<string, string> = {
  'com.garmin.android.apps.connectmobile': 'Garmin Connect',
  'com.strava': 'Strava',
  'com.sec.android.app.shealth': 'Samsung Health',
  'com.google.android.apps.fitness': 'Google Fit',
  'com.google.android.apps.healthdata': 'Health Connect',
  'com.fitbit.FitbitMobile': 'Fitbit',
  'fi.polar.polarflow': 'Polar Flow',
  'com.stt.android.suunto': 'Suunto',
  'com.suunto.connectivity': 'Suunto',
  'com.coros.coros': 'COROS',
  'com.huami.watch.hmwatchmanager': 'Zepp',
  'com.zepp.app': 'Zepp',
  'com.xiaomi.wearable': 'Mi Fitness',
  'com.mi.health': 'Mi Fitness',
  'com.huawei.health': 'Huawei Health',
  'com.hihonor.health': 'HONOR Health',
  'com.heytap.health.international': 'OHealth',
  'com.yf.smart.coros.dist': 'COROS',
  'nl.appyhapps.healthsync': 'Health Sync',
  'com.wahoofitness.fitness': 'Wahoo',
  'com.withings.wiscale2': 'Withings',
  'com.ouraring.oura': 'Oura',
  'com.whoop.android': 'WHOOP',
  'com.nike.plusgps': 'Nike Run Club',
  'com.adidas.app': 'adidas Running',
  'com.runtastic.android': 'adidas Running',
  'com.komoot.android': 'Komoot',
  'com.zwift.android.prod': 'Zwift',
  'com.peloton.callisto': 'Peloton',
  'com.myfitnesspal.android': 'MyFitnessPal',
  'com.samsung.android.wear.shealth': 'Samsung Health',
  'com.ascensis.app': 'Ascensis',
};

/** Package segments that never name the app. */
const GENERIC = new Set(['com', 'net', 'org', 'io', 'app', 'apps', 'android', 'mobile', 'prod', 'release']);

/** A recognisable name for the app that recorded an import. Unknown packages fall back to their most specific word. */
export function sourceAppName(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value) return null;
  const known = KNOWN_APPS[value] ?? KNOWN_APPS[value.toLowerCase()];
  if (known) return known;
  // Not a package name (Apple Health sends display names): keep it as it is.
  if (/\s/.test(value) || !/^[a-z][\w]*(\.[\w]+)+$/i.test(value)) return value;
  const parts = value.split('.').filter((p) => !GENERIC.has(p.toLowerCase()));
  const word = parts[0] ?? value;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * Platform workout types that some apps write wrongly, by app. Strava has no
 * American football, yet its Health Connect export writes its "Football"
 * (soccer) as FOOTBALL_AMERICAN.
 */
const TYPE_FIXES: Record<string, Record<string, string>> = {
  'com.strava': { FOOTBALL_AMERICAN: 'SOCCER' },
};

/** The workout type an app meant, correcting the known mislabels above. */
export function correctedPlatformType(platformType: string, sourceApp: string | null | undefined): string {
  return (sourceApp && TYPE_FIXES[sourceApp]?.[platformType]) || platformType;
}

/** How an unmapped platform type is labelled on the device ("FOOTBALL_AMERICAN" → "football american"). */
const labelOf = (platformType: string) => platformType.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();

/**
 * Server-side repair for imports from app builds without the fix above: they
 * arrive as `other_sport` labelled with the wrong platform type. Returns the
 * activity type it should have been, or null when nothing needs correcting.
 */
export function correctedImportType(w: { typeKey: string; sourceApp?: string | null; label?: string | null }): string | null {
  if (w.typeKey !== 'other_sport' || !w.sourceApp || !w.label) return null;
  for (const [from, to] of Object.entries(TYPE_FIXES[w.sourceApp] ?? {})) {
    if (labelOf(from) !== w.label.toLowerCase()) continue;
    return ACTIVITY_TYPES.find((t) => t.category !== 'lifestyle' && t.healthConnectTypes?.includes(to))?.key ?? null;
  }
  return null;
}
