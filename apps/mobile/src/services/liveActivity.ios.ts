import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { ActivityWidgetProps } from '@/widgets/activity.ios';

import { tr } from '@/lib/i18n';

/** Widget text in the app's language (the widget itself cannot translate). */
const labels = () => ({ liveLabel: tr('LIVE'), progressLabel: tr('SESSION IN PROGRESS') });

const logoAsset = require('@/assets/images/icon.png');
let logoPromise: Promise<string | undefined> | null = null;

// Expo Go can bundle expo-widgets' JavaScript, but it does not contain the
// ExpoWidgets native module. Keep the in-app live banner working there and
// only load the widget implementation in a development/production build.
const expoWidgetsNativeModule = requireOptionalNativeModule('ExpoWidgets');

async function logoUri(): Promise<string | undefined> {
  if (!expoWidgetsNativeModule) return undefined;
  const { widgetsDirectory } = await import('expo-widgets').catch(() => ({ widgetsDirectory: null }));
  if (!widgetsDirectory) return undefined;
  if (!logoPromise) {
    logoPromise = Asset.loadAsync(logoAsset).then(async ([asset]) => {
      if (!asset?.localUri) return undefined;
      // `uiImage` loads synchronously on the Live Activity's render pass, which has a far
      // tighter time budget than a normal widget refresh; the source icon is 1024x1024, so
      // decoding it at full size risked timing out and falling back to the system's gray
      // "content unavailable" view. Pre-shrink to the size it's actually shown at (@3x of 18pt).
      const resized = await ImageManipulator.manipulate(asset.localUri).resize({ width: 54, height: 54 }).renderAsync();
      const saved = await resized.saveAsync({ format: SaveFormat.PNG });
      const destination = `${widgetsDirectory}/ascensis-icon.png`;
      await FileSystem.copyAsync({ from: saved.uri, to: destination });
      // expo-widgets' native Image view resolves `uiImage` with `URL(string:)`, which needs
      // a scheme to successfully load the file — a bare filesystem path silently fails.
      return `file://${destination}`;
    }).catch(() => undefined);
  }
  return logoPromise;
}

export async function startLiveActivity(props: Omit<ActivityWidgetProps, 'logoUri' | 'liveLabel' | 'progressLabel'>) {
  if (!expoWidgetsNativeModule) return;
  const full = { ...props, ...labels(), logoUri: await logoUri() };
  try {
    const { startActivityWidget } = await import('@/widgets/activity.ios');
    startActivityWidget(full);
  } catch (error) {
    // Expo Go does not include the widget extension; the in-app banner remains available.
    console.warn('[LiveActivity] Failed to start:', error);
  }
  // The home-screen widget is a separate WidgetKit surface from the Live Activity
  // (ActivityKit) above: it needs its own snapshot push to show the live session.
  try {
    const { startActivityWidget: startHomeWidget } = await import('@/widgets/activity.home.ios');
    startHomeWidget(full);
  } catch (error) {
    console.warn('[LiveActivity] Failed to start home widget:', error);
  }
}

export async function updateLiveActivity(props: Omit<ActivityWidgetProps, 'logoUri' | 'liveLabel' | 'progressLabel'>) {
  if (!expoWidgetsNativeModule) return;
  const full = { ...props, ...labels(), logoUri: await logoUri() };
  try {
    const { updateActivityWidget } = await import('@/widgets/activity.ios');
    updateActivityWidget(full);
  } catch (error) {
    // Expo Go does not include the widget extension.
    console.warn('[LiveActivity] Failed to update:', error);
  }
  try {
    const { updateActivityWidget: updateHomeWidget } = await import('@/widgets/activity.home.ios');
    updateHomeWidget(full);
  } catch (error) {
    console.warn('[LiveActivity] Failed to update home widget:', error);
  }
}

export function endLiveActivity() {
  if (!expoWidgetsNativeModule) return;
  void import('@/widgets/activity.ios')
    .then(({ endActivityWidget }) => endActivityWidget())
    .catch((error) => console.warn('[LiveActivity] Failed to end:', error));
  void import('@/widgets/activity.home.ios')
    .then(({ endActivityWidget }) => endActivityWidget())
    .catch((error) => console.warn('[LiveActivity] Failed to end home widget:', error));
}
