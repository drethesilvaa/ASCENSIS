import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Device from 'expo-device';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { api } from '@/api/client';
import { deleteSecret, getSecret, setSecret } from '@/api/storage';
import { tr } from '@/lib/i18n';
import { notificationTarget } from '@/lib/notificationTarget';
import { track } from '@/services/monitoring';

export type PushState =
  | { status: 'registered' }
  | { status: 'denied' }
  | { status: 'unavailable'; reason: string };

const PROJECT_ID = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;

/** Expo Go does not ship the native modules remote push needs, so importing expo-notifications there crashes. */
const IS_EXPO_GO = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/** The token this device last registered, so signing out can unregister it. */
const TOKEN_KEY = 'ascensis.push-token';

/**
 * Android channels, one per kind of news, so an athlete can silence one in the
 * system settings without losing the rest. The server picks the channel per
 * category (apps/api/src/modules/notifications/delivery.ts, ANDROID_CHANNEL).
 * People waiting on you get HIGH importance (heads-up banner); the rest DEFAULT.
 */
const CHANNELS = [
  { id: 'people', name: 'Friends, rivals and invitations', description: 'Friend requests, tags, kudos, rivalries, challenges and invitations.', high: true },
  { id: 'progress', name: 'Achievements and milestones', description: 'Achievements, ranks, evolutions and completed quests.', high: false },
  { id: 'reminders', name: 'Reminders', description: 'XP waiting to be claimed, a goal nearly done, your puzzle streak, weekly recaps.', high: false },
  { id: 'guild', name: 'Guild news', description: 'Weekly results, leagues and duels.', high: false },
] as const;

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
      // "default" stays for pushes sent before channels existed.
      await Notifications.setNotificationChannelAsync('default', { name: 'Ascensis', importance: Notifications.AndroidImportance.DEFAULT, lightColor: '#D9B76A' });
      for (const c of CHANNELS) {
        await Notifications.setNotificationChannelAsync(c.id, {
          name: tr(c.name),
          description: tr(c.description),
          importance: c.high ? Notifications.AndroidImportance.HIGH : Notifications.AndroidImportance.DEFAULT,
          lightColor: '#D9B76A',
        });
      }
    }
    const current = await Notifications.getPermissionsAsync();
    const permission = current.granted ? current : await Notifications.requestPermissionsAsync();
    if (!permission.granted) return { status: 'denied' };

    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: PROJECT_ID });
    await api('/notifications/push-token', { method: 'POST', body: { token, platform: Platform.OS } });
    await setSecret(TOKEN_KEY, token).catch(() => undefined);
    return { status: 'registered' };
  } catch (error) {
    return { status: 'unavailable', reason: error instanceof Error ? error.message : 'Push registration failed.' };
  }
}

/**
 * Stop this device receiving the signed-in account's pushes. Call before the
 * session ends (it needs the access token). Best effort: never throws.
 */
export async function unregisterPush(): Promise<void> {
  try {
    const token = await getSecret(TOKEN_KEY);
    if (!token) return;
    await api('/notifications/push-token', { method: 'DELETE', body: { token } });
    await deleteSecret(TOKEN_KEY);
    await setAppBadge(0);
  } catch {
    // Offline: the server reassigns the token to whoever signs in next on this device.
  }
}

/** Show the inbox's unread count on the app icon (iOS, and Android launchers that support it). */
export async function setAppBadge(count: number): Promise<void> {
  if (Platform.OS === 'web' || IS_EXPO_GO) return;
  try {
    const Notifications = await loadNotifications();
    await Notifications.setBadgeCountAsync(Math.max(0, count));
  } catch {
    // Badges are a nicety; a launcher without them is fine.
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
      if (data.reminder === 'retest_due') track('retest_reminder_opened', { reason: 'due', ...(typeof data.typeKey === 'string' ? { typeKey: data.typeKey } : {}) });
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

/**
 * A notification from this phone, not the server: the health sync found new
 * watch sessions while the app was in the background ("New activity detected").
 * Silent no-op where notifications are off or unsupported.
 */
export async function notifyLocally(title: string, body: string, data: Record<string, unknown>): Promise<void> {
  if (Platform.OS === 'web' || IS_EXPO_GO) return;
  try {
    const Notifications = await loadNotifications();
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    await Notifications.scheduleNotificationAsync({ content: { title, body, data }, trigger: Platform.OS === 'android' ? { channelId: 'progress' } : null });
  } catch {
    // Best-effort: the app shows the same sessions the next time it opens.
  }
}

/**
 * A reminder from this phone at a set time ("measure your resting heart rate
 * tomorrow morning"). Resolves false where it cannot be scheduled: web, Expo
 * Go, or notifications not allowed.
 */
export async function remindLocallyAt(date: Date, title: string, body: string, data: Record<string, unknown>): Promise<boolean> {
  if (Platform.OS === 'web' || IS_EXPO_GO) return false;
  try {
    const Notifications = await loadNotifications();
    if (!(await Notifications.getPermissionsAsync()).granted) return false;
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, ...(Platform.OS === 'android' ? { channelId: 'progress' } : {}) },
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Schedule a local notification and return its id (null where it cannot be
 * scheduled), so the caller can cancel exactly what it scheduled.
 */
export async function scheduleLocalAt(date: Date, title: string, body: string, data: Record<string, unknown>): Promise<string | null> {
  if (Platform.OS === 'web' || IS_EXPO_GO) return null;
  try {
    const Notifications = await loadNotifications();
    if (!(await Notifications.getPermissionsAsync()).granted) return null;
    return await Notifications.scheduleNotificationAsync({
      content: { title, body, data },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date, ...(Platform.OS === 'android' ? { channelId: 'reminders' } : {}) },
    });
  } catch {
    return null;
  }
}

/** Cancel local notifications scheduled by `scheduleLocalAt`. */
export async function cancelLocal(ids: readonly string[]): Promise<void> {
  if (Platform.OS === 'web' || IS_EXPO_GO || ids.length === 0) return;
  try {
    const Notifications = await loadNotifications();
    await Promise.all(ids.map((id) => Notifications.cancelScheduledNotificationAsync(id).catch(() => undefined)));
  } catch {
    // Nothing scheduled can be reached: nothing to cancel.
  }
}

