/**
 * How workouts reach Ascensis without a watch (recorded in Ascensis, or by a
 * phone app) and how each watch brand's app gets them into Health Connect, which is all
 * Ascensis reads on Android. Menu names are the ones the makers or third-party
 * guides described in December 2026 and change between app versions; brands
 * without a dependable direct route go through a go-between app.
 */
export interface CompanionApp {
  name: string;
  packageName: string;
}

export interface GuideRoute {
  /** Shown above the steps when there is more than one way. */
  title?: string;
  note?: string;
  /** Recorded in Ascensis itself: offers the start screen instead of another app. */
  record?: boolean;
  apps: CompanionApp[];
  steps: string[];
}

export interface WatchGuide {
  id: string;
  /** Chip label: what the athlete records with. */
  label: string;
  /** The brand's own app: used to spot what is on the phone and to read the check result. */
  app?: CompanionApp;
  /** Phone makers (lower case) whose owners most likely wear this. */
  makers: string[];
  notice?: string;
  routes: GuideRoute[];
}

const SAMSUNG: CompanionApp = { name: 'Samsung Health', packageName: 'com.sec.android.app.shealth' };
const GARMIN: CompanionApp = { name: 'Garmin Connect', packageName: 'com.garmin.android.apps.connectmobile' };
const FITBIT: CompanionApp = { name: 'Fitbit', packageName: 'com.fitbit.FitbitMobile' };
const MI: CompanionApp = { name: 'Mi Fitness', packageName: 'com.xiaomi.wearable' };
const ZEPP: CompanionApp = { name: 'Zepp', packageName: 'com.huami.watch.hmwatchmanager' };
const OHEALTH: CompanionApp = { name: 'OHealth', packageName: 'com.heytap.health.international' };
const HUAWEI: CompanionApp = { name: 'Huawei Health', packageName: 'com.huawei.health' };
const HONOR: CompanionApp = { name: 'HONOR Health', packageName: 'com.hihonor.health' };
const POLAR: CompanionApp = { name: 'Polar Flow', packageName: 'fi.polar.polarflow' };
const COROS: CompanionApp = { name: 'COROS', packageName: 'com.yf.smart.coros.dist' };
const SUUNTO: CompanionApp = { name: 'Suunto', packageName: 'com.stt.android.suunto' };
const STRAVA: CompanionApp = { name: 'Strava', packageName: 'com.strava' };
const HEALTH_SYNC: CompanionApp = { name: 'Health Sync', packageName: 'nl.appyhapps.healthsync' };

const ALLOW = 'When Health Connect asks, allow it to write exercise, distance and heart rate.';

const viaStrava = (app: CompanionApp | undefined, connect: string): GuideRoute => ({
  title: 'Option 1: through Strava',
  note: 'Strava passes on activities recorded with GPS.',
  apps: app ? [app, STRAVA] : [STRAVA],
  steps: [connect, 'In Strava, open You, then Settings, then Manage Apps and Devices, then Health Connect.', ALLOW],
});

const viaHealthSync: GuideRoute = {
  title: 'Option 2: through Health Sync',
  note: 'Made by another company. Paid after a free trial.',
  apps: [HEALTH_SYNC],
  steps: ['In Health Sync, choose your watch app as the source and Health Connect as the destination.', 'Turn on activities, then allow the access it asks for.'],
};

const THIRD_PARTY = 'These are other companies’ apps: your workouts pass through them under their own privacy terms.';

export const WATCH_GUIDES: WatchGuide[] = [
  {
    id: 'phone', label: 'No watch, just my phone', makers: [],
    notice: 'Recording in Ascensis needs nothing else. The other options are for workouts you record in another app, and need steps 2 and 3 below.',
    routes: [
      { title: 'Record in Ascensis', record: true, apps: [], steps: ['Start a session, choose your sport and begin.', 'For runs, rides and walks outdoors, allow location so Ascensis records the route and distance.', 'When you end the session, it goes to your log.'] },
      { title: 'With Strava', note: 'Strava passes on activities recorded with GPS.', apps: [STRAVA], steps: ['Record your activity in Strava.', 'In Strava, open You, then Settings, then Manage Apps and Devices, then Health Connect.', ALLOW] },
      { title: 'With Samsung Health', note: 'It can also bring over the steps your phone counts.', apps: [SAMSUNG], steps: ['In Samsung Health, open Settings, then Health Connect.', 'Under App permissions, choose Samsung Health and allow exercise, distance and steps.', 'Record your workout in Samsung Health, then open Ascensis.'] },
    ],
  },
  {
    id: 'samsung', label: 'Samsung Galaxy', app: SAMSUNG, makers: ['samsung'],
    routes: [{ apps: [SAMSUNG], steps: ['In Samsung Health, open Settings, then Health Connect.', 'Under App permissions, choose Samsung Health and allow exercise, distance and heart rate.', 'After a workout, open Samsung Health and pull down to bring it over from the watch.'] }],
  },
  {
    id: 'xiaomi', label: 'Xiaomi / Redmi', app: MI, makers: ['xiaomi', 'redmi', 'poco'],
    routes: [{ apps: [MI], steps: ['In Mi Fitness, open Profile and look for Health Connect in the settings or under third-party data.', ALLOW, 'After a workout, open Mi Fitness and let it sync.'] }],
  },
  {
    id: 'huawei', label: 'Huawei', app: HUAWEI, makers: ['huawei'],
    notice: 'We found no dependable direct link from Huawei Health to Health Connect, so another app has to pass your workouts on.',
    routes: [viaStrava(HUAWEI, 'In Huawei Health, open Me, then Privacy management, then Data sharing and authorization, and connect Strava.'), viaHealthSync],
  },
  {
    id: 'garmin', label: 'Garmin', app: GARMIN, makers: [],
    routes: [{ apps: [GARMIN], steps: ['In Garmin Connect, open More, then Settings, then Connected Apps, then Health Connect.', ALLOW, 'After a workout, open Garmin Connect and sync your watch.'] }],
  },
  {
    id: 'amazfit', label: 'Amazfit / Zepp', app: ZEPP, makers: [],
    routes: [{ apps: [ZEPP], steps: ['In Zepp, open Profile and look for Health Connect in the settings or connected accounts.', ALLOW, 'After a workout, open Zepp and let it sync.'] }],
  },
  {
    id: 'google', label: 'Pixel Watch / Fitbit', app: FITBIT, makers: ['google'],
    routes: [{ apps: [FITBIT], steps: ['In the Fitbit or Google Health app, open the settings and connect Health Connect.', ALLOW, 'After a workout, open the app and let it sync.'] }],
  },
  {
    id: 'oneplus', label: 'OnePlus / OPPO', app: OHEALTH, makers: ['oneplus', 'oppo', 'realme'],
    routes: [{ apps: [OHEALTH], steps: ['Update OHealth, then open its settings and turn on Health Connect.', ALLOW, 'After a workout, open OHealth and let it sync.'] }],
  },
  {
    id: 'honor', label: 'HONOR', app: HONOR, makers: ['honor'],
    notice: 'Look for Health Connect in HONOR Health first. If it is not there, use one of the other apps below.',
    routes: [{ title: 'Directly', apps: [HONOR], steps: ['In HONOR Health, look for Health Connect in the settings.', ALLOW] }, viaHealthSync],
  },
  {
    id: 'polar', label: 'Polar', app: POLAR, makers: [],
    routes: [{ apps: [POLAR], steps: ['Update Polar Flow, then open Health Connect inside it and connect.', ALLOW, 'After a workout, open Polar Flow and sync your watch.'] }],
  },
  {
    id: 'coros', label: 'COROS', app: COROS, makers: [],
    routes: [{ apps: [COROS], steps: ['In the COROS app, look for Health Connect and turn it on.', ALLOW, 'After a workout, open COROS and sync your watch.'] }],
  },
  {
    id: 'suunto', label: 'Suunto', app: SUUNTO, makers: [],
    notice: 'We found no direct link from the Suunto app to Health Connect, so another app has to pass your workouts on.',
    routes: [viaStrava(SUUNTO, 'In the Suunto app, connect Strava.'), viaHealthSync],
  },
  {
    id: 'other', label: 'Another watch or app', makers: [],
    notice: 'Look for Health Connect in your watch app’s settings. If it is not there, use one of the apps below.',
    routes: [viaStrava(undefined, 'In your watch app, connect Strava.'), viaHealthSync],
  },
];

export const thirdPartyNote = (guide: WatchGuide): string | null => (guide.routes.some((r) => r.apps.some((a) => a === STRAVA || a === HEALTH_SYNC)) ? THIRD_PARTY : null);

export const guidePackages = (): string[] => [...new Set(WATCH_GUIDES.flatMap((g) => g.routes.flatMap((r) => r.apps.map((a) => a.packageName))))];

/**
 * The guide to open first. A watch app on the phone says more than the phone's
 * maker, except Samsung Health, which comes preinstalled on Samsung phones.
 */
export function suggestGuide(installed: string[], maker: string | null | undefined): string {
  const has = (g: WatchGuide) => !!g.app && installed.includes(g.app.packageName);
  const found = WATCH_GUIDES.find((g) => g.id !== 'samsung' && has(g)) ?? WATCH_GUIDES.find(has);
  if (found) return found.id;
  const name = maker?.trim().toLowerCase() ?? '';
  return WATCH_GUIDES.find((g) => g.makers.includes(name))?.id ?? 'samsung';
}

export interface CheckVerdict {
  tone: 'success' | 'warning';
  title: string;
  body: string;
}

export function checkVerdict(check: { exerciseAllowed: boolean; workouts: number; sources: string[] }): CheckVerdict {
  if (!check.exerciseAllowed) return { tone: 'warning', title: 'Ascensis cannot read exercise yet', body: 'Open Health Connect, choose Ascensis and allow exercise.' };
  if (!check.workouts) {
    return { tone: 'warning', title: 'No workouts in Health Connect', body: 'Nothing from the last 30 days has reached it, so your watch or phone app is not sharing yet. Check step 1, record a short workout, open the app that recorded it, then check again.' };
  }
  const count = check.workouts === 1 ? '1 workout' : `${check.workouts} workouts`;
  return { tone: 'success', title: 'Workouts found', body: `Health Connect has ${count} from the last 30 days, shared by ${check.sources.join(', ') || 'another app'}.` };
}
