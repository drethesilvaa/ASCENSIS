import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Ascensis (bundle id com.ascensis.reality): real-world sport progression. (The fantasy edition, the
 * "Ascensis" app with id com.ascensis.app, is retired and no longer built.)
 *
 * Name, bundle id, URL scheme and API live here; everything else comes from app.json.
 */
const APP = { name: 'Ascensis', id: 'com.ascensis.reality', scheme: 'ascensisreality', apiUrl: process.env.EXPO_PUBLIC_REALITY_API_URL };

export default ({ config }: ConfigContext): ExpoConfig => {
  const edition = 'reality';
  const v = APP;
  return {
    ...config,
    name: v.name,
    slug: config.slug ?? 'ascensis',
    scheme: v.scheme,
    ios: { ...config.ios, bundleIdentifier: v.id },
    android: { ...config.android, package: v.id },
    // Route maps: Apple Maps on iOS needs no key; Google Maps on Android does. Without
    // GOOGLE_MAPS_ANDROID_API_KEY the Android app draws routes as an outline instead.
    extra: { ...config.extra, edition, apiUrl: v.apiUrl, androidMaps: !!process.env.GOOGLE_MAPS_ANDROID_API_KEY },
    // Sentry's build step uploads source maps so crash reports show the real code. It only
    // runs when SENTRY_AUTH_TOKEN is set (an EAS secret); without it the build would fail on
    // Android, and crash reporting still works, just with minified stack traces.
    plugins: [
      ...(config.plugins ?? []),
      'expo-font',
      'expo-status-bar',
      ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY }] as [string, Record<string, string | undefined>],
      ...(process.env.SENTRY_AUTH_TOKEN
        ? [['@sentry/react-native/expo', { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT, url: process.env.SENTRY_URL }] as [string, Record<string, string | undefined>]]
        : []),
    ],
  };
};
