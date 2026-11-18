import type { ImageSourcePropType } from 'react-native';

// Reality has no fantasy hero or world-banner artwork.
const ART: Record<string, ImageSourcePropType> = {};

export type ArtSlot = 'portrait' | 'fullbody' | 'hero' | 'heroAction' | 'banner' | 'background' | 'quest';

export function artFor(slot: ArtSlot, subject: string): ImageSourcePropType | null {
  return ART[`${slot}/${subject}`] ?? null;
}

export const registeredArt = (): string[] => Object.keys(ART);
