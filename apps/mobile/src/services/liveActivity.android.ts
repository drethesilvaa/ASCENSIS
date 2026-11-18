import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import type { ActivityWidgetProps } from '@/widgets/activity.android';
import { startAndroidForegroundActivity, updateAndroidForegroundActivity, stopAndroidForegroundActivity } from '../../modules/ascensis-activity';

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

export async function startLiveActivity(props: Omit<ActivityWidgetProps, 'logoUri'>) {
  try {
    const { startActivityWidget } = await import('@/widgets/activity.android');
    startActivityWidget({ ...props, logoUri: await logoUri() });
    startAndroidForegroundActivity(props.activityName, props.startedAt, props.setCount);
  } catch {
    // Expo Go does not include the widget extension; the in-app banner remains available.
  }
}

export async function updateLiveActivity(props: Omit<ActivityWidgetProps, 'logoUri'>) {
  try {
    const { updateActivityWidget } = await import('@/widgets/activity.android');
    updateActivityWidget({ ...props, logoUri: await logoUri() });
    updateAndroidForegroundActivity(props.activityName, props.startedAt, props.setCount);
  } catch {
    // Expo Go does not include the widget extension.
  }
}

export function endLiveActivity() {
  void import('@/widgets/activity.android').then(({ endActivityWidget }) => endActivityWidget()).catch(() => undefined);
  stopAndroidForegroundActivity();
}
