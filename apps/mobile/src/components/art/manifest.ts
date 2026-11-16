import type { ImageSourcePropType } from 'react-native';
import { isReality } from '@/edition';

/**
 * Art manifest — the single place where painted illustrations are wired in.
 *
 * Asset ids follow `<slot>/<subject>[_<variant>]`, mirroring the file layout
 * under assets/art (see docs/ART_PIPELINE.md):
 *
 *   portrait/<raceKey>          character portrait, per form
 *   fullbody/<raceKey>          full-body illustration, per form
 *   hero/<heroKey>              hero benchmark portrait
 *   heroAction/<heroKey>         contextual hero action illustration
 *   banner/<screen>              interconnected world scene for a tab header
 *   background/<name>           atmospheric backgrounds
 *   quest/<questKey>            quest illustrations
 *
 * Metro needs static `require` calls, so each delivered asset is registered
 * here by hand. Anything not registered falls back to the vector artwork
 * that ships with the app, so the UI never has a hole in it.
 *
 * Example, once assets/art/portrait/wakened.png exists:
 *   'portrait/wakened': require('@/assets/art/portrait/wakened.png'),
 */
// Hero benchmark artwork is fictional world content, not user identity art.
// User avatars remain profile photos or the neutral customizable fallback.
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
  // Hero portraits and world banners depict Ilvaren; the Reality edition shows none.
  if (isReality && (slot === 'hero' || slot === 'banner')) return null;
  return ART[`${slot}/${subject}`] ?? null;
}

export const registeredArt = (): string[] => Object.keys(ART);
