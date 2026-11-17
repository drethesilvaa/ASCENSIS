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

/** Restart the JavaScript app so every style is rebuilt with the new palette. */
export async function reloadApp() {
  if (web) {
    globalThis.location?.reload();
    return;
  }
  try {
    const Updates = await import('expo-updates');
    await Updates.reloadAsync();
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
