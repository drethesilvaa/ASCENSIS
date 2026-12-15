import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { tr } from '@/lib/i18n';
import { useLiveActivity, type TimedRouteSample } from '@/stores/liveActivity';
import { dialog } from '@/lib/dialog';

export const RUN_LOCATION_TASK = 'ascensis-live-run-location';

type LocationTaskData = { locations?: Location.LocationObject[] };
let foregroundSubscription: Location.LocationSubscription | null = null;
/** "Not now" on the disclosure holds until the app restarts, so pausing and resuming a session does not ask again. */
let backgroundDeclined = false;

/**
 * Prominent disclosure shown before the system's background location prompt (Google Play
 * requires it): what is collected, when, and why, with a way to decline. Resolves true to continue.
 */
function discloseBackgroundLocation(): Promise<boolean> {
  return new Promise((resolve) => {
    dialog.alert(
      tr('Keep recording with the screen locked'),
      tr('Ascensis uses your location in the background to keep recording your route, distance and pace while the phone is locked or in your pocket. It is used only while a session is running, with a notification showing, and stops when you end the session.'),
      [
        { text: tr('Not now'), style: 'cancel', onPress: () => resolve(false) },
        { text: tr('Continue'), onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

function addLocations(locations: readonly Location.LocationObject[]): void {
  const add = useLiveActivity.getState().addRouteSample;
  for (const location of locations) {
    add({
      latitude: location.coords.latitude,
      longitude: location.coords.longitude,
      accuracy: location.coords.accuracy,
      altitude: location.coords.altitude,
      time: location.timestamp,
    });
  }
}

// This must be registered at module load so iOS/Android can deliver samples after the
// JavaScript app has been suspended or relaunched in the background.
TaskManager.defineTask<LocationTaskData>(RUN_LOCATION_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  addLocations(data.locations);
});

export async function requestRunLocationPermission(): Promise<{ background: boolean }> {
  const foreground = await Location.requestForegroundPermissionsAsync();
  if (foreground.status !== Location.PermissionStatus.GRANTED) throw new Error(tr('Location access is needed to record your route.'));

  // Background permission is best-effort. A foreground-only run is still useful when the
  // athlete declines it, while the UI can explain that locking the phone may pause tracking.
  let background = false;
  // The web has no background location task: track while the page is open.
  if (Platform.OS === 'web') return { background };
  try {
    const current = await Location.getBackgroundPermissionsAsync();
    if (current.status === Location.PermissionStatus.GRANTED) return { background: true };
    if (!current.canAskAgain) return { background: false };
    // The disclosure is a Google Play rule; iOS explains with its own prompt text.
    if (Platform.OS === 'android' && (backgroundDeclined || !(await discloseBackgroundLocation()))) {
      backgroundDeclined = true;
      return { background: false };
    }
    const result = await Location.requestBackgroundPermissionsAsync();
    background = result.status === Location.PermissionStatus.GRANTED;
  } catch {
    // Some platforms/builds do not expose a background permission prompt.
  }
  return { background };
}

export async function startRunTracking(): Promise<{ background: boolean }> {
  const permission = await requestRunLocationPermission();
  if (!(await Location.hasServicesEnabledAsync())) throw new Error(tr('Location services are turned off on this device.'));
  useLiveActivity.getState().setTrackingMode(permission.background ? 'background' : 'foreground');

  if (permission.background) {
    const alreadyRunning = await Location.hasStartedLocationUpdatesAsync(RUN_LOCATION_TASK);
    if (alreadyRunning) return permission;
    await Location.startLocationUpdatesAsync(RUN_LOCATION_TASK, {
      accuracy: Location.Accuracy.BestForNavigation,
      distanceInterval: 5,
      timeInterval: 1000,
      pausesUpdatesAutomatically: false,
      activityType: Location.ActivityType.Fitness,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: tr('Ascensis is recording your session'),
        notificationBody: tr('GPS tracking is active'),
        notificationColor: '#D9B76A',
      },
    });
  } else if (!foregroundSubscription) {
    foregroundSubscription = await Location.watchPositionAsync(
      { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 5, timeInterval: 1000 },
      (location) => addLocations([location]),
    );
  }
  return permission;
}

/** Restart a task after an app relaunch without showing a second permission prompt. */
export async function resumeRunTrackingIfPossible(): Promise<boolean> {
  const foreground = await Location.getForegroundPermissionsAsync();
  if (foreground.status !== Location.PermissionStatus.GRANTED || !(await Location.hasServicesEnabledAsync())) return false;
  const background = await Location.getBackgroundPermissionsAsync().catch(() => ({ status: Location.PermissionStatus.DENIED }));
  useLiveActivity.getState().setTrackingMode(background.status === Location.PermissionStatus.GRANTED ? 'background' : 'foreground');
  if (background.status !== Location.PermissionStatus.GRANTED) {
    if (!foregroundSubscription) {
      foregroundSubscription = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 5, timeInterval: 1000 },
        (location) => addLocations([location]),
      );
    }
    return true;
  }
  if (await Location.hasStartedLocationUpdatesAsync(RUN_LOCATION_TASK)) return true;
  await Location.startLocationUpdatesAsync(RUN_LOCATION_TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    distanceInterval: 5,
    timeInterval: 1000,
    pausesUpdatesAutomatically: false,
    activityType: Location.ActivityType.Fitness,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: tr('Ascensis is recording your session'),
      notificationBody: tr('GPS tracking is active'),
      notificationColor: '#D9B76A',
    },
  });
  return true;
}

export async function stopRunTracking(): Promise<void> {
  foregroundSubscription?.remove();
  foregroundSubscription = null;
  try {
    if (await Location.hasStartedLocationUpdatesAsync(RUN_LOCATION_TASK)) await Location.stopLocationUpdatesAsync(RUN_LOCATION_TASK);
  } catch {
    // Finishing a run must still be possible if the OS already stopped the task.
  }
}

/** Exposed for tests and diagnostics without leaking the native location object. */
export function toRouteSample(location: Location.LocationObject): TimedRouteSample {
  return { latitude: location.coords.latitude, longitude: location.coords.longitude, accuracy: location.coords.accuracy, altitude: location.coords.altitude, time: location.timestamp };
}
