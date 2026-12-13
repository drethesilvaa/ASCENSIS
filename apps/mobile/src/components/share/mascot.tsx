import { findSticker, isVibeId, SPORT_STICKERS, VIBE_IDS, type VibeId } from '@ascensis/engine';
import type { ReactNode } from 'react';
import { Image, type ImageSourcePropType, Pressable, ScrollView, View } from 'react-native';
import { T, Text } from '@/components/ui';
import { tick } from '@/lib/cycleHaptics';
import { tr } from '@/lib/i18n';
import { colors, fonts, radius, space } from '@/theme';

/** The mascot's session vibes (384px, no wordmark: the sticker already carries the summit mark). */
export const VIBE_ART: Record<VibeId, ImageSourcePropType> = {
  pr: require('../../../assets/stickers/vibes/pr.webp'),
  proud: require('../../../assets/stickers/vibes/proud.webp'),
  hyped: require('../../../assets/stickers/vibes/hyped.webp'),
  determined: require('../../../assets/stickers/vibes/determined.webp'),
  exhausted: require('../../../assets/stickers/vibes/exhausted.webp'),
  sore: require('../../../assets/stickers/vibes/sore.webp'),
  chill: require('../../../assets/stickers/vibes/chill.webp'),
  coffee: require('../../../assets/stickers/vibes/coffee.webp'),
  matcha: require('../../../assets/stickers/vibes/matcha.webp'),
  hungry: require('../../../assets/stickers/vibes/hungry.webp'),
  restday: require('../../../assets/stickers/vibes/restday.webp'),
  lazy: require('../../../assets/stickers/vibes/lazy.webp'),
  nervous: require('../../../assets/stickers/vibes/nervous.webp'),
  guilty: require('../../../assets/stickers/vibes/guilty.webp'),
};

/** Earned sport stickers, by art file (`SportStickerDef.art`). */
export const SPORT_ART: Record<string, ImageSourcePropType> = {
  running: require('../../../assets/stickers/sports/running.webp'),
  cycling: require('../../../assets/stickers/sports/cycling.webp'),
  swimming: require('../../../assets/stickers/sports/swimming.webp'),
  strength: require('../../../assets/stickers/sports/strength.webp'),
  bjj: require('../../../assets/stickers/sports/bjj.webp'),
  'bjj-blue': require('../../../assets/stickers/sports/bjj-blue.webp'),
  'bjj-purple': require('../../../assets/stickers/sports/bjj-purple.webp'),
  'bjj-black': require('../../../assets/stickers/sports/bjj-black.webp'),
  striking: require('../../../assets/stickers/sports/striking.webp'),
  football: require('../../../assets/stickers/sports/football.webp'),
  basketball: require('../../../assets/stickers/sports/basketball.webp'),
  racket: require('../../../assets/stickers/sports/racket.webp'),
  walking: require('../../../assets/stickers/sports/walking.webp'),
  mobility: require('../../../assets/stickers/sports/mobility.webp'),
  surfing: require('../../../assets/stickers/sports/surfing.webp'),
  volleyball: require('../../../assets/stickers/sports/volleyball.webp'),
  handball: require('../../../assets/stickers/sports/handball.webp'),
  rowing: require('../../../assets/stickers/sports/rowing.webp'),
  judo: require('../../../assets/stickers/sports/judo.webp'),
  dance: require('../../../assets/stickers/sports/dance.webp'),
  conditioning: require('../../../assets/stickers/sports/conditioning.webp'),
  crossfit: require('../../../assets/stickers/sports/crossfit.webp'),
  climbing: require('../../../assets/stickers/sports/climbing.webp'),
  karate: require('../../../assets/stickers/sports/karate.webp'),
  wrestling: require('../../../assets/stickers/sports/wrestling.webp'),
  rugby: require('../../../assets/stickers/sports/rugby.webp'),
  snow: require('../../../assets/stickers/sports/snow.webp'),
  'wheelchair-racing': require('../../../assets/stickers/sports/wheelchair-racing.webp'),
  handcycling: require('../../../assets/stickers/sports/handcycling.webp'),
  'wheelchair-basketball': require('../../../assets/stickers/sports/wheelchair-basketball.webp'),
  'wheelchair-rugby': require('../../../assets/stickers/sports/wheelchair-rugby.webp'),
  'seated-strength': require('../../../assets/stickers/sports/seated-strength.webp'),
  'sitting-volleyball': require('../../../assets/stickers/sports/sitting-volleyball.webp'),
  boccia: require('../../../assets/stickers/sports/boccia.webp'),
};

/** The art for any sticker id: a vibe or an earned sport sticker. */
export function stickerArt(id: string): ImageSourcePropType | undefined {
  if (isVibeId(id)) return VIBE_ART[id];
  const def = SPORT_STICKERS.find((d) => d.id === id);
  return def ? SPORT_ART[def.art] : undefined;
}

/** Where the mascot sits: over the top of the stats, at the bottom corner, or beside them. */
export type MascotLayout = 'peek' | 'corner' | 'beside';
export const MASCOT_LAYOUTS: { value: MascotLayout; label: string }[] = [
  { value: 'peek', label: 'Peeking' },
  { value: 'corner', label: 'Corner' },
  { value: 'beside', label: 'Beside' },
];
export function isMascotLayout(v: unknown): v is MascotLayout {
  return v === 'peek' || v === 'corner' || v === 'beside';
}

/** Mascot size as a share of the sticker's width. */
const SIZE = 0.34;
/** How far a peeking mascot dips onto the sticker, as a share of its own size: only its feet, over the sticker's clear top. In the corner and beside it never overlaps, so it can't cover a number. */
const OVERLAP = 0.14;
/** Space between the mascot and the sticker beside it, as a share of the sticker's width. */
const GAP = 0.02;

/** The sticker's width when it shares `width` with a mascot in `layout`. */
export function stickerWidthWith(width: number, layout: MascotLayout | null): number {
  if (!layout) return width;
  return layout === 'beside' ? Math.floor(width / (1 + SIZE + GAP)) : Math.floor(width * 0.86);
}

/**
 * A sticker with the mascot fixed in one of three places. The block grows to
 * hold it, so the exported PNG is the sticker and the mascot together on a
 * clear background. `stickerWidth` is the width the sticker itself is drawn at.
 */
export function WithMascot({ vibe, layout, stickerWidth, children }: { vibe: string | null; layout: MascotLayout; stickerWidth: number; children: ReactNode }) {
  const source = vibe ? stickerArt(vibe) : undefined;
  if (!source) return <>{children}</>;
  const m = Math.round(stickerWidth * SIZE);
  const tuck = layout === 'peek' ? Math.round(m * OVERLAP) : 0;
  const art = <Image source={source} style={{ width: m, height: m }} resizeMode="contain" fadeDuration={0} accessibilityIgnoresInvertColors />;
  if (layout === 'beside') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start' }}>
        <View style={{ marginRight: Math.round(stickerWidth * GAP) }}>{art}</View>
        <View>{children}</View>
      </View>
    );
  }
  const peek = layout === 'peek';
  return (
    <View style={{ alignSelf: 'flex-start', width: stickerWidth, paddingTop: peek ? m - tuck : 0, paddingBottom: peek ? 0 : m - tuck }}>
      {children}
      <View style={peek ? { position: 'absolute', top: 0, right: stickerWidth * 0.08 } : { position: 'absolute', bottom: 0, right: 0 }}>{art}</View>
    </View>
  );
}

/**
 * The mascot row on the share sheet: none, the suggested vibe, the athlete's
 * earned sport stickers (this session's sport first), then the other vibes.
 */
export function MascotPicker({ value, suggested, earned = [], onChange }: { value: string | null; suggested: VibeId; earned?: string[]; onChange: (v: string | null) => void }) {
  const order: (string | null)[] = [null, suggested, ...earned, ...VIBE_IDS.filter((v) => v !== suggested)];
  return (
    <View style={{ gap: space.xs }}>
      <T variant="label">{tr('Ascensi')}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
        {order.map((v) => {
          const on = v === value;
          const name = v ? tr(findSticker(v)?.name ?? v) : tr('No Ascensi');
          return (
            <Pressable
              key={v ?? 'none'}
              accessibilityRole="radio"
              accessibilityLabel={v === suggested ? `${name} · ${tr('Suggested')}` : name}
              accessibilityState={{ selected: on }}
              onPress={() => { if (!on) { tick(); onChange(v); } }}
              style={{ width: 60, height: 60, borderRadius: radius.md, borderWidth: 2, borderColor: on ? colors.gold : colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface }}>
              {v ? (
                <Image source={stickerArt(v)} style={{ width: 48, height: 48 }} resizeMode="contain" fadeDuration={0} accessibilityIgnoresInvertColors />
              ) : (
                <Text style={{ fontFamily: fonts.bodySemiBold, fontSize: 11, color: colors.textMuted, textAlign: 'center' }}>{tr('No Ascensi')}</Text>
              )}
              {v === suggested ? <View style={{ position: 'absolute', top: 4, right: 4, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.gold }} /> : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
