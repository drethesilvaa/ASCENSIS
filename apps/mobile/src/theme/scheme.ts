import * as SecureStore from 'expo-secure-store';
import { Appearance, DevSettings, Platform } from 'react-native';

export type ThemePreference = 'system' | 'light' | 'dark';
export type Scheme = 'light' | 'dark';

const KEY = 'ascensis.theme';
const web = Platform.OS === 'web';

/**
 * Read synchronously at startup, before any style is built: the app's styles
 * are created once when their modules load, so the palette has to be settled
 * first. A new install has no stored choice and follows the phone.
 */
export function readThemePreference(): ThemePreference {
  try {
    const value = web ? globalThis.localStorage?.getItem(KEY) : SecureStore.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

export function resolveScheme(preference: ThemePreference): Scheme {
  if (preference !== 'system') return preference;
  return Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
}

export const themePreference = readThemePreference();
/** The scheme this launch of the app is drawn in. */
export const scheme: Scheme = resolveScheme(themePreference);

/** The launch splash look (app.json, expo-splash-screen), reused for every restart cover. */
export const SPLASH_BG = '#000000';
export const SPLASH_IMAGE: number = require('../../assets/images/splash-icon.png');

/** True once a restart has been asked for: the root swaps to the brand cover until the app reloads. */
let reloading = false;
const reloadListeners = new Set<() => void>();
export const isReloading = () => reloading;
export function onReloadingChange(listener: () => void) {
  reloadListeners.add(listener);
  return () => { reloadListeners.delete(listener); };
}

/** Restart the JavaScript app so every style is rebuilt with the new palette. */
export async function reloadApp() {
  if (!reloading) {
    reloading = true;
    reloadListeners.forEach((listener) => listener());
    // Let the cover paint before the JS runtime is torn down.
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  if (web) {
    globalThis.location?.reload();
    return;
  }
  try {
    const Updates = await import('expo-updates');
    await Updates.reloadAsync({
      reloadScreenOptions: { backgroundColor: SPLASH_BG, image: SPLASH_IMAGE, imageResizeMode: 'contain', fade: true },
    });
  } catch {
    DevSettings.reload();
  }
}

/** Save the choice and redraw the app in it. */
export async function setThemePreference(preference: ThemePreference) {
  if (web) globalThis.localStorage?.setItem(KEY, preference);
  else await SecureStore.setItemAsync(KEY, preference);
  if (resolveScheme(preference) !== scheme) await reloadApp();
}
