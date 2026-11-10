import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { api } from '@/api/client';

export type PushState =
  | { status: 'registered' }
  | { status: 'denied' }
  | { status: 'unavailable'; reason: string };

const PROJECT_ID = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

/**
 * Ask for notification permission and register this device with the server.
 *
 * Push needs a physical device and an EAS project id; without them the app
 * still shows every notification in its in-app inbox, and this function
 * reports plainly why push is not active rather than pretending it is.
 */
export async function registerForPush(): Promise<PushState> {
  if (Platform.OS === 'web') return { status: 'unavailable', reason: 'Push notifications are not available in the browser.' };
  if (!Device.isDevice) return { status: 'unavailable', reason: 'Push notifications need a physical device.' };
  if (!PROJECT_ID) return { status: 'unavailable', reason: 'Push is not configured for this build (EXPO_PUBLIC_EAS_PROJECT_ID is not set).' };

  try {
    const current = await Notifications.getPermissionsAsync();
    const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
    if (!permission.granted) return { status: 'denied' };

    if (Platform.OS === 'android') {
      // eslint-disable-next-line import/namespace -- AndroidImportance is exported; the import plugin cannot follow the re-export
      await Notifications.setNotificationChannelAsync('default', { name: 'Ascensis', importance: Notifications.AndroidImportance.DEFAULT, lightColor: '#D9B76A' });
    }
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: PROJECT_ID });
    await api('/notifications/push-token', { method: 'POST', body: { token, platform: Platform.OS } });
    return { status: 'registered' };
  } catch (error) {
    return { status: 'unavailable', reason: error instanceof Error ? error.message : 'Push registration failed.' };
  }
}
