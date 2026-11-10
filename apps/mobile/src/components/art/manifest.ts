import type { ImageSourcePropType } from 'react-native';

/**
 * Art manifest — the single place where painted illustrations are wired in.
 *
 * Asset ids follow `<slot>/<subject>[_<variant>]`, mirroring the file layout
 * under assets/art (see docs/ART_PIPELINE.md):
 *
 *   portrait/<raceKey>          character portrait, per form
 *   fullbody/<raceKey>          full-body illustration, per form
 *   hero/<heroKey>              hero benchmark portrait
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
const ART: Record<string, ImageSourcePropType> = {
  // Approved Higgsfield production artwork. Unregistered forms intentionally
  // continue to use the deterministic vector fallback in Portrait.
  'portrait/human-masculine': require('@/assets/art/portrait/human-masculine.png'),
  'portrait/human-feminine': require('@/assets/art/portrait/human.png'),
  'portrait/wakened-masculine': require('@/assets/art/portrait/wakened-masculine.png'),
  'portrait/wakened-feminine': require('@/assets/art/portrait/wakened.png'),
  'portrait/stoneblood-masculine': require('@/assets/art/portrait/stoneblood-masculine.png'),
  'portrait/galeborn-masculine': require('@/assets/art/portrait/galeborn-masculine.png'),
  'portrait/emberheart-masculine': require('@/assets/art/portrait/emberheart-masculine.png'),
  'fullbody/human': require('@/assets/art/fullbody/human.png'),
  'fullbody/wakened-masculine': require('@/assets/art/fullbody/wakened-masculine.png'),
  'hero/brannoch': require('@/assets/art/hero/brannoch.png'),
  'hero/ysolde': require('@/assets/art/hero/ysolde.png'),
  'hero/oryn': require('@/assets/art/hero/oryn.png'),
};

export type ArtSlot = 'portrait' | 'fullbody' | 'hero' | 'background' | 'quest';

export function artFor(slot: ArtSlot, subject: string): ImageSourcePropType | null {
  return ART[`${slot}/${subject}`] ?? null;
}

export const registeredArt = (): string[] => Object.keys(ART);
