import { Asset } from 'expo-asset';
import { PermissionsAndroid } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import type { ActivityWidgetProps } from '@/widgets/activity.android';
import { startAndroidForegroundActivity, updateAndroidForegroundActivity, stopAndroidForegroundActivity } from '../../modules/ascensis-activity';

import { tr } from '@/lib/i18n';

/** Widget text in the app's language (the widget itself cannot translate). */
const labels = (startedAt: number) => {
  const started = new Date(startedAt);
  const time = `${String(started.getHours()).padStart(2, '0')}:${String(started.getMinutes()).padStart(2, '0')}`;
  return { liveLabel: tr('LIVE'), startedAtLabel: tr('Started {0}', { '0': time }) };
};

const logoAsset = require('@/assets/images/icon.png');
let logoPromise: Promise<string | undefined> | null = null;

async function logoUri(): Promise<string | undefined> {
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

/**
 * Android 14+ only allows the session timer's foreground service while activity
 * recognition is granted. Asked once when a session starts; if it is refused the
 * session still runs in the app, just without the ongoing notification.
 */
async function ensureActivityRecognition(): Promise<void> {
  const permission = PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION;
  if (!permission || (await PermissionsAndroid.check(permission))) return;
  await PermissionsAndroid.request(permission, {
    title: tr('Keep your session timer running'),
    message: tr('Allow physical activity access so Ascensis can show your session timer in the notification bar while you train.'),
    buttonPositive: tr('Continue'),
  }).catch(() => undefined);
}

export async function startLiveActivity(props: Omit<ActivityWidgetProps, 'logoUri' | 'liveLabel' | 'startedAtLabel'>) {
  await ensureActivityRecognition();
  // The foreground service does not depend on the home-screen widget, so it starts first.
  startAndroidForegroundActivity(props.activityName, props.startedAt, props.metricLabel ?? '');
  try {
    const { startActivityWidget } = await import('@/widgets/activity.android');
    startActivityWidget({ ...props, ...labels(props.startedAt), logoUri: await logoUri() });
  } catch {
    // Expo Go does not include the widget extension; the in-app banner remains available.
  }
}

export async function updateLiveActivity(props: Omit<ActivityWidgetProps, 'logoUri' | 'liveLabel' | 'startedAtLabel'>) {
  updateAndroidForegroundActivity(props.activityName, props.startedAt, props.metricLabel ?? '');
  try {
    const { updateActivityWidget } = await import('@/widgets/activity.android');
    updateActivityWidget({ ...props, ...labels(props.startedAt), logoUri: await logoUri() });
  } catch {
    // Expo Go does not include the widget extension.
  }
}

export function endLiveActivity() {
  void import('@/widgets/activity.android').then(({ endActivityWidget }) => endActivityWidget()).catch(() => undefined);
  stopAndroidForegroundActivity();
}
