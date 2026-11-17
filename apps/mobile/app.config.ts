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
    extra: { ...config.extra, edition, apiUrl: v.apiUrl },
  };
};
