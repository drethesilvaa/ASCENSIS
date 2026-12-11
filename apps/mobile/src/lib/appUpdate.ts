/** What the version endpoint says about store builds (GET /api/v1/app/version). */
export interface AppVersionInfo {
  latest: string | null;
  minimumSupported: string | null;
  /** Newest uploaded test build testers can install (TestFlight, Play closed testing). Older API versions omit it. */
  latestBuild?: { version: string; buildNumber: number } | null;
  storeUrl: string | null;
}

/** What is installed: the store version and the build number (CFBundleVersion / versionCode). */
export interface Installed {
  version: string | null;
  build: string | null;
}

export type UpdateState = { kind: 'none' } | { kind: 'available'; version: string; storeUrl: string; key: string } | { kind: 'required'; version: string; storeUrl: string };

/** Compares dotted versions number by number: "1.10.0" is newer than "1.9.3". Missing parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

const VERSION = /^\d+(\.\d+){0,2}$/;

/** How a dismissal is remembered: per store version, or per test build. */
export const dismissKey = (state: UpdateState): string | null => (state.kind === 'available' ? state.key : null);

/**
 * Whether this build should be updated. Without an update link, or with an installed version that
 * cannot be read, nothing is shown: a prompt with no way to act on it, or one that blocks by
 * mistake, is worse than none.
 *
 * Test builds keep the same version and only raise the build number, so a newer uploaded build
 * counts too, compared by build number.
 */
export function updateState(installed: Installed, info: AppVersionInfo | null, dismissed: string | null = null): UpdateState {
  const version = installed.version;
  if (!version || !VERSION.test(version) || !info?.storeUrl) return { kind: 'none' };
  const { minimumSupported, latest, storeUrl } = info;
  if (minimumSupported && VERSION.test(minimumSupported) && compareVersions(version, minimumSupported) < 0) {
    return { kind: 'required', version: latest && VERSION.test(latest) ? latest : minimumSupported, storeUrl };
  }
  if (latest && VERSION.test(latest) && compareVersions(version, latest) < 0 && dismissed !== latest) {
    return { kind: 'available', version: latest, storeUrl, key: latest };
  }
  const build = Number.parseInt(installed.build ?? '', 10);
  const next = info.latestBuild;
  if (next && Number.isFinite(build) && VERSION.test(next.version) && compareVersions(next.version, version) >= 0) {
    const newer = compareVersions(next.version, version) > 0 || next.buildNumber > build;
    const key = `${next.version}(${next.buildNumber})`;
    if (newer && dismissed !== key) return { kind: 'available', version: `${next.version} (${next.buildNumber})`, storeUrl, key };
  }
  return { kind: 'none' };
}
