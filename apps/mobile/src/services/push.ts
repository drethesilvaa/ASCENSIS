import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { api } from '@/api/client';
import { notificationTarget } from '@/lib/notificationTarget';

export type PushState =
  | { status: 'registered' }
  | { status: 'denied' }
  | { status: 'unavailable'; reason: string };

const PROJECT_ID = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;

/** Expo Go does not ship the native modules remote push needs, so importing expo-notifications there crashes. */
const IS_EXPO_GO = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

let handlerSet = false;
/** Loaded on demand so screens that import this file still work where push is unsupported. */
async function loadNotifications() {
  const Notifications = await import('expo-notifications');
  if (!handlerSet) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
    });
    handlerSet = true;
  }
  return Notifications;
}

if (Platform.OS !== 'web' && !IS_EXPO_GO) void loadNotifications();

/**
 * Ask for notification permission and register this device with the server.
 *
 * Push needs a physical device and an EAS project id; without them the app
 * still shows every notification in its in-app inbox, and this function
 * reports plainly why push is not active rather than pretending it is.
 */
export async function registerForPush(): Promise<PushState> {
  if (Platform.OS === 'web') return { status: 'unavailable', reason: 'Push notifications are not available in the browser.' };
  if (IS_EXPO_GO) return { status: 'unavailable', reason: 'Push notifications need a development or store build; Expo Go does not support them.' };
  if (!Device.isDevice) return { status: 'unavailable', reason: 'Push notifications need a physical device.' };
  if (!PROJECT_ID) return { status: 'unavailable', reason: 'Push is not configured for this build (EXPO_PUBLIC_EAS_PROJECT_ID is not set).' };

  try {
    const Notifications = await loadNotifications();
    // Android 13+ shows the permission dialog only once the app has a notification channel:
    // without one, requestPermissionsAsync returns "denied" and nothing appears on screen.
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', { name: 'Ascensis', importance: Notifications.AndroidImportance.DEFAULT, lightColor: '#D9B76A' });
    }
    const current = await Notifications.getPermissionsAsync();
    const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
    if (!permission.granted) return { status: 'denied' };

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: PROJECT_ID });
    await api('/notifications/push-token', { method: 'POST', body: { token, platform: Platform.OS } });
    return { status: 'registered' };
  } catch (error) {
    return { status: 'unavailable', reason: error instanceof Error ? error.message : 'Push registration failed.' };
  }
}

/** True when notifications are already allowed, without showing a prompt. */
export async function pushAlreadyAllowed(): Promise<boolean> {
  if (Platform.OS === 'web' || IS_EXPO_GO || !Device.isDevice) return false;
  try {
    const Notifications = await loadNotifications();
    return (await Notifications.getPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/**
 * Open the screen a tapped push points at, and mark it read. Covers a tap
 * that launched the app (cold start) and taps while it is running. Mount once,
 * inside the signed-in layout.
 */
export function usePushTapRouting(): void {
  useEffect(() => {
    if (Platform.OS === 'web' || IS_EXPO_GO) return;
    let subscription: { remove: () => void } | undefined;
    let cancelled = false;
    const handled = new Set<string>();
    const open = (response: { notification: { request: { identifier: string; content: { data?: Record<string, unknown> | null } } } } | null) => {
      if (!response) return;
      const { identifier, content } = response.notification.request;
      if (handled.has(identifier)) return;
      handled.add(identifier);
      const data = content.data ?? {};
      if (typeof data.notificationId === 'string') void api(`/notifications/${data.notificationId}/read`, { method: 'POST' }).catch(() => undefined);
      const href = notificationTarget(data);
      if (href) router.push(href);
    };
    void loadNotifications().then(async (Notifications) => {
      if (cancelled) return;
      subscription = Notifications.addNotificationResponseReceivedListener(open);
      const launch = await Notifications.getLastNotificationResponseAsync();
      open(launch);
      // Forget it, so a later ordinary launch does not reopen the same screen.
      if (launch) await Notifications.clearLastNotificationResponseAsync();
    }).catch(() => undefined);
    return () => { cancelled = true; subscription?.remove(); };
  }, []);
}
