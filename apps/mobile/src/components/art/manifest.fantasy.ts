import type { ImageSourcePropType } from 'react-native';

const ART: Record<string, ImageSourcePropType> = {
  'hero/brannoch': require('@/assets/art/hero/portraits/brannoch.png'),
  'hero/ysolde': require('@/assets/art/hero/portraits/ysolde.png'),
  'hero/tavi': require('@/assets/art/hero/portraits/tavi.png'),
  'hero/mirelle': require('@/assets/art/hero/portraits/mirelle.png'),
  'hero/dagna': require('@/assets/art/hero/portraits/dagna.png'),
  'hero/oryn': require('@/assets/art/hero/portraits/oryn.png'),
  'heroAction/brannoch': require('@/assets/art/hero/actions/brannoch.png'),
  'heroAction/ysolde': require('@/assets/art/hero/actions/ysolde.png'),
  'heroAction/tavi': require('@/assets/art/hero/actions/tavi.png'),
  'heroAction/mirelle': require('@/assets/art/hero/actions/mirelle.png'),
  'heroAction/dagna': require('@/assets/art/hero/actions/dagna.png'),
  'heroAction/oryn': require('@/assets/art/hero/actions/oryn.png'),
  'heroAction/brannoch-curl': require('@/assets/art/hero/actions/brannoch-curl.png'),
  'banner/quests': require('@/assets/art/banners/quests.png'),
  'banner/realm': require('@/assets/art/banners/realm.png'),
  'banner/character': require('@/assets/art/banners/character.png'),
};

export type ArtSlot = 'portrait' | 'fullbody' | 'hero' | 'heroAction' | 'banner' | 'background' | 'quest';

export function artFor(slot: ArtSlot, subject: string): ImageSourcePropType | null {
  return ART[`${slot}/${subject}`] ?? null;
}

export const registeredArt = (): string[] => Object.keys(ART);
