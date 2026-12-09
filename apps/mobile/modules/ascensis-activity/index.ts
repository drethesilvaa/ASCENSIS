import { requireOptionalNativeModule } from 'expo-modules-core';

type NativeActivityModule = {
  start(activityName: string, startedAt: number, metricLabel: string): void;
  update(activityName: string, startedAt: number, metricLabel: string): void;
  stop(): void;
};

const NativeActivity = requireOptionalNativeModule<NativeActivityModule>('AscensisActivity');

/** metricLabel is pre-translated and sport-specific ("3 SETS", "5 ROUNDS", "4.2 km") — empty for sports with no secondary metric. */
export function startAndroidForegroundActivity(activityName: string, startedAt: number, metricLabel: string) {
  NativeActivity?.start(activityName, startedAt, metricLabel);
}

export function updateAndroidForegroundActivity(activityName: string, startedAt: number, metricLabel: string) {
  NativeActivity?.update(activityName, startedAt, metricLabel);
}

export function stopAndroidForegroundActivity() {
  NativeActivity?.stop();
}
