import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { requireOptionalNativeModule } from 'expo-modules-core';
import type { ActivityWidgetProps } from '@/widgets/activity.ios';

import { tr } from '@/lib/i18n';

/** Widget text in the app's language (the widget itself cannot translate). */
const labels = () => ({ liveLabel: tr('LIVE'), setsLabel: tr('SETS'), progressLabel: tr('SESSION IN PROGRESS') });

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
      const destination = `${widgetsDirectory}/ascensis-icon.png`;
      await FileSystem.copyAsync({ from: asset.localUri, to: destination });
      return destination;
    }).catch(() => undefined);
  }
  return logoPromise;
}

export async function startLiveActivity(props: Omit<ActivityWidgetProps, 'logoUri' | 'liveLabel' | 'setsLabel' | 'progressLabel'>) {
  if (!expoWidgetsNativeModule) return;
  try {
    const { startActivityWidget } = await import('@/widgets/activity.ios');
    startActivityWidget({ ...props, ...labels(), logoUri: await logoUri() });
  } catch (error) {
    // Expo Go does not include the widget extension; the in-app banner remains available.
    console.warn('[LiveActivity] Failed to start:', error);
  }
}

export async function updateLiveActivity(props: Omit<ActivityWidgetProps, 'logoUri' | 'liveLabel' | 'setsLabel' | 'progressLabel'>) {
  if (!expoWidgetsNativeModule) return;
  try {
    const { updateActivityWidget } = await import('@/widgets/activity.ios');
    updateActivityWidget({ ...props, ...labels(), logoUri: await logoUri() });
  } catch (error) {
    // Expo Go does not include the widget extension.
    console.warn('[LiveActivity] Failed to update:', error);
  }
}

export function endLiveActivity() {
  if (!expoWidgetsNativeModule) return;
  void import('@/widgets/activity.ios')
    .then(({ endActivityWidget }) => endActivityWidget())
    .catch((error) => console.warn('[LiveActivity] Failed to end:', error));
}
