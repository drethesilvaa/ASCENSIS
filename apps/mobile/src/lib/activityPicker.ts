import type { ActivityCategory } from '@ascensis/engine';
import type { TrackAKey } from '@/locales/track-a';

/** The three sections every sport picker (the full `/log` screen, "log the week") groups activity types into. */
export const ACTIVITY_GROUPS: { category: ActivityCategory; title: TrackAKey }[] = [
  { category: 'fitness', title: 'a.log.group.fitness' },
  { category: 'sport', title: 'a.log.group.sport' },
  { category: 'lifestyle', title: 'a.log.group.lifestyle' },
];

/** Whether a search query (already trimmed and lower-cased) matches an activity's name or key. */
export const matchesQuery = (needle: string, name: string, key: string): boolean => !needle || `${name} ${key}`.toLowerCase().includes(needle);
