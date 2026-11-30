import type { ImageSourcePropType } from 'react-native';

const ART: Record<string, ImageSourcePropType> = {
  'hero/brannoch': require('@/assets/art/hero/portraits/brannoch.webp'),
  'hero/ysolde': require('@/assets/art/hero/portraits/ysolde.webp'),
  'hero/tavi': require('@/assets/art/hero/portraits/tavi.webp'),
  'hero/mirelle': require('@/assets/art/hero/portraits/mirelle.webp'),
  'hero/dagna': require('@/assets/art/hero/portraits/dagna.webp'),
  'hero/oryn': require('@/assets/art/hero/portraits/oryn.webp'),
  'heroAction/brannoch': require('@/assets/art/hero/actions/brannoch.webp'),
  'heroAction/ysolde': require('@/assets/art/hero/actions/ysolde.webp'),
  'heroAction/tavi': require('@/assets/art/hero/actions/tavi.webp'),
  'heroAction/mirelle': require('@/assets/art/hero/actions/mirelle.webp'),
  'heroAction/dagna': require('@/assets/art/hero/actions/dagna.webp'),
  'heroAction/oryn': require('@/assets/art/hero/actions/oryn.webp'),
  'heroAction/brannoch-curl': require('@/assets/art/hero/actions/brannoch-curl.webp'),
  'banner/quests': require('@/assets/art/banners/quests.webp'),
  'banner/realm': require('@/assets/art/banners/realm.webp'),
  'banner/character': require('@/assets/art/banners/character.webp'),
};

export type ArtSlot = 'portrait' | 'fullbody' | 'hero' | 'heroAction' | 'banner' | 'background' | 'quest';

export function artFor(slot: ArtSlot, subject: string): ImageSourcePropType | null {
  return ART[`${slot}/${subject}`] ?? null;
}

export const registeredArt = (): string[] => Object.keys(ART);
