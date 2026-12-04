import { readFileSync } from 'node:fs';
import { sourceAppName, translate } from '@ascensis/engine';
import { describe, expect, it } from 'vitest';
import { checkVerdict, guidePackages, suggestGuide, thirdPartyNote, WATCH_GUIDES } from '../src/lib/watchGuides';

const manifest = readFileSync(new URL('../modules/ascensis-apps/android/src/main/AndroidManifest.xml', import.meta.url), 'utf8');

describe('watch setup guides', () => {
  it('declares every app it opens, or Android hides it', () => {
    const declared = [...manifest.matchAll(/<package android:name="([^"]+)"/g)].map((m) => m[1]).sort();
    expect(declared).toEqual(guidePackages().sort());
  });

  it('names each app the same way imported workouts do', () => {
    for (const app of WATCH_GUIDES.flatMap((g) => g.routes.flatMap((r) => r.apps))) expect(sourceAppName(app.packageName)).toBe(app.name);
  });

  it('has Portuguese for every sentence', () => {
    const text = WATCH_GUIDES.flatMap((g) => [g.notice, thirdPartyNote(g), ...g.routes.flatMap((r) => [r.title, r.note, ...r.steps])]);
    for (const check of [
      { exerciseAllowed: false, workouts: 0, sources: [] },
      { exerciseAllowed: true, workouts: 0, sources: [] },
      { exerciseAllowed: true, workouts: 1, sources: ['Strava'] },
      { exerciseAllowed: true, workouts: 3, sources: ['Samsung Health'] },
    ]) {
      const verdict = checkVerdict(check);
      text.push(verdict.title, verdict.body);
    }
    const missing = [...new Set(text.filter((s): s is string => !!s))].filter((s) => translate('pt', s) === s);
    expect(missing).toEqual([]);
  });

  it('opens the guide for the watch app on the phone, then the phone maker', () => {
    expect(suggestGuide(['com.sec.android.app.shealth', 'com.garmin.android.apps.connectmobile'], 'samsung')).toBe('garmin');
    expect(suggestGuide(['com.sec.android.app.shealth'], 'samsung')).toBe('samsung');
    expect(suggestGuide([], 'HUAWEI')).toBe('huawei');
    expect(suggestGuide([], 'Redmi')).toBe('xiaomi');
    expect(suggestGuide([], null)).toBe('samsung');
  });
});
