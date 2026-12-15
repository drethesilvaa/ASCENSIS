import { ProgressionBadge } from '@/components/art/ProgressionBadge';
import type { ShareCardData } from './data';
import { capRows, liftRows, tallyGroups, wodRows } from './logic';
import { View } from 'react-native';
import Animated, { FadeInUp, ZoomIn } from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { AscensisLogo } from '@/components/art/AscensisLogo';
import { beltColour, MEDAL_COLOURS, MEDAL_NAMES } from '@/components/game/Bjj';
import { TrophyMedal } from '@/components/art/TrophyMedal';
import { getActivityType } from '@ascensis/engine';
import { activityIcon, Icon, Row, Text } from '@/components/ui';
import { tr, trMaybe } from '@/lib/i18n';
import { dateLocale } from '@/lib/i18n/state';
import { fonts } from '@/theme';
import { INK, OUTCOME_INK, shaded } from './ink';

/** The brand on a sticker: the summit path mark and the name, white. Every design uses this one. */
export function BrandMark({ u, size = 1, center = false }: { u: number; size?: number; center?: boolean }) {
  return (
    <Row gap={6 * u * size} align="center" style={center ? { alignSelf: 'center' } : { alignSelf: 'flex-start' }}>
      <AscensisLogo size={18 * u * size} color="#FFFFFF" />
      <Text allowFontScaling={false} style={shaded(u, { fontFamily: fonts.wordmark, fontSize: 10 * u * size, letterSpacing: 2.6 * u * size, color: '#FFFFFF', marginRight: -2.6 * u * size, includeFontPadding: false, textAlignVertical: 'center' })}>ASCENSIS</Text>
    </Row>
  );
}

/** Every roll of the session as a bar in the partner's belt colour, capped with how it went. */
export function RollTape({ strip, u, width, tall, live = false, legend }: { strip: NonNullable<ShareCardData['bjj']>['strip']; u: number; width: number; tall: boolean; live?: boolean; /** Text style for the key, e.g. white with a shadow on a sticker. */ legend?: object }) {
  const gap = 6 * u;
  const barW = Math.min(30 * u, (width - gap * (strip.length - 1)) / strip.length);
  const barH = (tall ? 84 : 40) * u;
  return (
    <View style={{ marginTop: (tall ? 26 : 12) * u }}>
      <Row gap={gap} align="flex-end">
        {strip.map((s, i) => (
          // One roll after another, rising like a tally.
          <Animated.View key={i} entering={live ? FadeInUp.delay(450 + i * 120).springify().damping(13).stiffness(160) : undefined} style={{ width: barW, height: barH, borderRadius: 6 * u, overflow: 'hidden', backgroundColor: beltColour(s.belt) ?? '#2B2838', borderWidth: 1, borderColor: 'rgba(238,234,242,0.16)' }}>
            <View style={{ flex: 1 }} />
            <View style={{ height: 9 * u, backgroundColor: OUTCOME_INK[s.outcome] }} />
          </Animated.View>
        ))}
      </Row>
      <Row gap={12 * u} style={{ marginTop: 8 * u }}>
        {(['win', 'loss', 'even'] as const).filter((o) => strip.some((s) => s.outcome === o)).map((o) => (
          <Row key={o} gap={5 * u} align="center">
            <View style={{ width: 7 * u, height: 7 * u, borderRadius: 4 * u, backgroundColor: OUTCOME_INK[o] }} />
            <Text allowFontScaling={false} style={{ fontFamily: fonts.bodyMedium, fontSize: 9.5 * u, letterSpacing: 1 * u, color: INK.muted, ...legend }}>{tr(o === 'win' ? 'Won' : o === 'loss' ? 'Lost' : 'Even').toUpperCase()}</Text>
          </Row>
        ))}
      </Row>
    </View>
  );
}

/**
 * The session's exercises, one line each: how many sets and what they were.
 * Where the sets differ, the best one is marked in the accent. Effort per set
 * is never shown.
 */
export function LiftList({ data, u, max, accent, text }: { data: ShareCardData; u: number; max: number; accent: string; /** Extra text style, e.g. white with a shadow on a sticker. */ text?: object }) {
  const { shown, hidden } = capRows(liftRows(data.lifts ?? [], data.weightUnit ?? 'kg', dateLocale(), !data.hideWeights), max);
  const base = { fontSize: 12 * u, color: INK.text, fontVariant: ['tabular-nums' as const], ...text };
  return (
    <View style={{ alignSelf: 'stretch', gap: 6 * u }}>
      {shown.map((r) => (
        <Row key={r.key} gap={10 * u} align="center">
          <Text allowFontScaling={false} numberOfLines={1} style={{ ...base, flex: 1, fontFamily: fonts.bodyBold }}>{trMaybe(r.name)}</Text>
          <Text allowFontScaling={false} numberOfLines={1} style={{ ...base, fontFamily: fonts.bodyMedium }}>
            {r.sets > 1 ? `${r.sets} ${tr('sets')} · ` : ''}
            {r.varied ? <Text allowFontScaling={false} style={{ color: accent, fontFamily: fonts.bodyBold }}>{`${tr('top')} ${r.top}`}</Text> : r.top}
          </Text>
        </Row>
      ))}
      {hidden > 0 ? <Text allowFontScaling={false} style={{ ...base, fontFamily: fonts.bodyMedium, opacity: 0.8 }}>{trMaybe(`+${hidden} more`)}</Text> : null}
    </View>
  );
}

/** The movements as written on a whiteboard: rep scheme in the accent, the movement, its load. */
export function WodList({ data, u, max, accent, text }: { data: ShareCardData; u: number; max: number; accent: string; text?: object }) {
  const { shown, hidden } = capRows(wodRows(data.wod?.movements ?? [], data.weightUnit ?? 'kg', dateLocale(), !data.hideWeights), max);
  const base = { fontSize: 12.5 * u, color: INK.text, fontVariant: ['tabular-nums' as const], ...text };
  return (
    <View style={{ alignSelf: 'stretch', gap: 6 * u }}>
      {shown.map((r) => (
        <Row key={r.key} gap={10 * u} align="center">
          <Text allowFontScaling={false} numberOfLines={1} style={{ ...base, minWidth: 62 * u, color: accent, fontFamily: fonts.poster }}>{r.scheme}</Text>
          <Text allowFontScaling={false} numberOfLines={1} style={{ ...base, flex: 1, fontFamily: fonts.bodyBold }}>{trMaybe(r.name)}</Text>
          {r.load ? <Text allowFontScaling={false} numberOfLines={1} style={{ ...base, fontFamily: fonts.bodyMedium }}>{r.load}</Text> : null}
        </Row>
      ))}
      {hidden > 0 ? <Text allowFontScaling={false} style={{ ...base, fontFamily: fonts.bodyMedium, opacity: 0.8 }}>{trMaybe(`+${hidden} more`)}</Text> : null}
    </View>
  );
}

/** The medal on its ribbon; without one, a plain disc for having competed. */
export function Medal({ medal, u, size, live = false, center = false }: { medal: keyof typeof MEDAL_COLOURS | null; u: number; size: number; live?: boolean; center?: boolean }) {
  const s = size * u;
  return (
    <Animated.View entering={live ? ZoomIn.delay(600).springify().damping(9).stiffness(140) : undefined} style={{ marginTop: center ? 0 : 18 * u, alignSelf: center ? 'center' : 'flex-start' }}>
      <Svg width={s} height={s} viewBox="0 0 64 64" accessibilityLabel={trMaybe(medal ? `${MEDAL_NAMES[medal]} medal` : 'Competed')}>
        <Path d="M20 2 L32 26 L44 2 Z" fill="#C8463F" />
        <Circle cx={32} cy={41} r={21} fill={medal ? MEDAL_COLOURS[medal] : '#5A5568'} />
        <Circle cx={32} cy={41} r={15} fill="none" stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={1.6} />
        {medal ? <Path d="M32 31.5 l3 6.2 6.8 1 -4.9 4.8 1.2 6.8 -6.1 -3.2 -6.1 3.2 1.2 -6.8 -4.9 -4.8 6.8 -1 Z" fill="#FFFFFF" fillOpacity={0.85} /> : null}
      </Svg>
    </Animated.View>
  );
}

/** Rounds as chalk marks: four strokes and a fifth across them. */
export function RoundTally({ rounds, u, color, width, center = false }: { rounds: number; u: number; color: string; width: number; center?: boolean }) {
  const groups = tallyGroups(rounds);
  if (!groups.length) return null;
  // Four groups to a row, shrunk if the room is narrower than that.
  const w = Math.min(46 * u, (width - 3 * 14 * u) / 4);
  const h = w * 0.95;
  return (
    <View accessible accessibilityLabel={`${tr('Rounds')} ${rounds}`} style={{ width: Math.min(width, 4 * w + 3 * 14 * u), alignSelf: center ? 'center' : 'flex-start', flexDirection: 'row', flexWrap: 'wrap', justifyContent: center ? 'center' : 'flex-start', gap: 14 * u }}>
      {groups.map((n, g) => (
        <Svg key={g} width={w} height={h} viewBox="0 0 46 44">
          {Array.from({ length: Math.min(4, n) }, (_, i) => <Line key={i} x1={8 + i * 10} y1={4} x2={7 + i * 10} y2={40} stroke={color} strokeWidth={4.5} strokeLinecap="round" />)}
          {n === 5 ? <Line x1={2} y1={32} x2={44} y2={12} stroke={color} strokeWidth={4.5} strokeLinecap="round" /> : null}
        </Svg>
      ))}
    </View>
  );
}

/** A trophy's medal: its painted art where the app has it, the drawn medal otherwise. Never locked: only earned trophies are shared. */
export function TrophyArt({ trophy, size }: { trophy: { key: string; title: string; category: string; icon: string; medal?: 'challenge' | 'profile' | 'class' }; size: number }) {
  // A fixed square that never shrinks, so no layout can squeeze the medal into an oval.
  const art = trophy.medal === 'challenge'
    ? <TrophyMedal kind="challenge" category={trophy.category} icon="flag" size={size} label={trMaybe(trophy.title)} />
    : trophy.medal === 'profile' || trophy.medal === 'class'
      ? <ProgressionBadge kind={trophy.medal} badgeKey={trophy.key} size={size} label={trMaybe(trophy.title)} />
      : <TrophyMedal kind="achievement" category={trophy.category} icon={trophy.icon} size={size} label={trMaybe(trophy.title)} artKey={trophy.key} />;
  return <View accessible accessibilityRole="image" accessibilityLabel={trMaybe(trophy.title)} style={{ width: size, height: size, flexGrow: 0, flexShrink: 0, aspectRatio: 1 }}>{art}</View>;
}

/** A week can hold 21 sessions: the card lists the first ones and counts the rest. */
const LEG_ROWS = 7;

/** A brick's legs or a week's sessions in order: the sport, its distance and its time. */
export function LegList({ data, u, accent, text }: { data: ShareCardData; u: number; accent: string; text?: object }) {
  const base = { fontSize: 12.5 * u, color: INK.text, fontVariant: ['tabular-nums' as const], ...text };
  return (
    <View style={{ alignSelf: 'stretch', gap: 7 * u }}>
      {(data.legs ?? []).slice(0, LEG_ROWS).map((l, i) => (
        <Row key={i} gap={10 * u} align="center">
          {l.day ? <View style={{ width: 40 * u }}><Text allowFontScaling={false} numberOfLines={1} style={{ ...base, fontFamily: fonts.bodyMedium, opacity: 0.7 }}>{l.day}</Text></View> : null}
          <Icon name={activityIcon(l.typeKey)} size={16 * u} color={accent} strokeWidth={1.8} />
          <Text allowFontScaling={false} numberOfLines={1} style={{ ...base, flex: 1, fontFamily: fonts.bodyBold }}>{tr(getActivityType(l.typeKey)?.name ?? l.typeKey)}</Text>
          {l.distance ? <Text allowFontScaling={false} numberOfLines={1} style={{ ...base, fontFamily: fonts.bodyMedium }}>{l.distance}</Text> : null}
          <Text allowFontScaling={false} numberOfLines={1} style={{ ...base, fontFamily: fonts.bodyBold, color: accent, minWidth: 52 * u, textAlign: 'right' }}>{l.time}</Text>
        </Row>
      ))}
      {(data.legs?.length ?? 0) > LEG_ROWS ? (
        <Text allowFontScaling={false} style={{ ...base, fontFamily: fonts.bodyMedium, opacity: 0.7 }}>{tr('+{0} more', { 0: data.legs!.length - LEG_ROWS })}</Text>
      ) : null}
    </View>
  );
}
