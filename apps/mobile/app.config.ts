import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Two apps from one codebase. APP_VARIANT picks the edition:
 *
 *   APP_VARIANT=fantasy (default)  →  "Ascensis", the world of Ilvaren
 *   APP_VARIANT=reality            →  "Ascensis Reality", real-world sport
 *
 * Each variant has its own name, bundle id, URL scheme and API, so both can
 * be installed side by side and published as separate store listings.
 * Everything else comes from app.json.
 */
type Variant = 'fantasy' | 'reality';

const VARIANTS: Record<Variant, { name: string; id: string; scheme: string; apiUrl?: string }> = {
  fantasy: { name: 'Ascensis', id: 'com.ascensis.app', scheme: 'ascensis', apiUrl: process.env.EXPO_PUBLIC_API_URL },
  reality: { name: 'Ascensis Reality', id: 'com.ascensis.reality', scheme: 'ascensisreality', apiUrl: process.env.EXPO_PUBLIC_REALITY_API_URL },
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const edition: Variant = process.env.APP_VARIANT === 'reality' ? 'reality' : 'fantasy';
  const v = VARIANTS[edition];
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
      ['react-native-maps', { androidGoogleMapsApiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY }] as [string, Record<string, string | undefined>],
      ...(process.env.SENTRY_AUTH_TOKEN
        ? [['@sentry/react-native/expo', { organization: process.env.SENTRY_ORG, project: process.env.SENTRY_PROJECT, url: process.env.SENTRY_URL }] as [string, Record<string, string | undefined>]]
        : []),
    ],
  };
};
