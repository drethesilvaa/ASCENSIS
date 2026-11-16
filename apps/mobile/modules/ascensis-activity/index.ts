import { requireOptionalNativeModule } from 'expo-modules-core';

type NativeActivityModule = {
  start(activityName: string, startedAt: number, setCount: number): void;
  update(activityName: string, startedAt: number, setCount: number): void;
  stop(): void;
};

const NativeActivity = requireOptionalNativeModule<NativeActivityModule>('AscensisActivity');

export function startAndroidForegroundActivity(activityName: string, startedAt: number, setCount: number) {
  NativeActivity?.start(activityName, startedAt, setCount);
}

export function updateAndroidForegroundActivity(activityName: string, startedAt: number, setCount: number) {
  NativeActivity?.update(activityName, startedAt, setCount);
}

export function stopAndroidForegroundActivity() {
  NativeActivity?.stop();
}
