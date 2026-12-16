/** The one "What friends see" choice, read from and written to the profile's sharing switches. */
export type SharingLevel = 'summary' | 'full' | 'maps';
type Sharing = { publicRecentActivities: boolean; publicSessionDetails?: boolean; publicActivityRoutes?: boolean; publicActivityPhotos?: boolean; publicMatchResults?: boolean };

/** What a full session includes that the athlete has switched off: a custom mix, not one of the levels. */
export function switchedOff(p: Sharing): ('photos' | 'matches')[] {
  return [...(p.publicActivityPhotos === false ? ['photos' as const] : []), ...(p.publicMatchResults === false ? ['matches' as const] : [])];
}

/** Null when sessions are not shared at all, or when what is shared matches none of the levels. */
export function sharingLevel(p: Sharing): SharingLevel | null {
  if (!p.publicRecentActivities) return null;
  if (p.publicSessionDetails === false) return 'summary';
  if (switchedOff(p).length) return null;
  return p.publicActivityRoutes ? 'maps' : 'full';
}

export function sharingPatch(level: SharingLevel): Record<string, boolean> {
  const base = { publicRecentActivities: true, sharingPromptPending: false };
  if (level === 'summary') return { ...base, publicSessionDetails: false, publicActivityRoutes: false };
  return { ...base, publicSessionDetails: true, publicActivityPhotos: true, publicMatchResults: true, publicActivityRoutes: level === 'maps' };
}
