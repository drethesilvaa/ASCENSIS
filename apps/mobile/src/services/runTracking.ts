import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { useLiveActivity, type TimedRouteSample } from '@/stores/liveActivity';

export const RUN_LOCATION_TASK = 'ascensis-live-run-location';

type LocationTaskData = { locations?: Location.LocationObject[] };
let foregroundSubscription: Location.LocationSubscription | null = null;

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
  if (foreground.status !== Location.PermissionStatus.GRANTED) throw new Error('Location access is needed to record a live run.');

  // Background permission is best-effort. A foreground-only run is still useful when the
  // athlete declines it, while the UI can explain that locking the phone may pause tracking.
  let background = false;
  try {
    const result = await Location.requestBackgroundPermissionsAsync();
    background = result.status === Location.PermissionStatus.GRANTED;
  } catch {
    // Some platforms/builds do not expose a background permission prompt.
  }
  return { background };
}

export async function startRunTracking(): Promise<{ background: boolean }> {
  const permission = await requestRunLocationPermission();
  if (!(await Location.hasServicesEnabledAsync())) throw new Error('Location services are turned off on this device.');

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
        notificationTitle: 'Ascensis is recording your run',
        notificationBody: 'GPS tracking is active',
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
      notificationTitle: 'Ascensis is recording your run',
      notificationBody: background.status === Location.PermissionStatus.GRANTED ? 'GPS tracking is active' : 'Keep Ascensis open for GPS tracking',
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
