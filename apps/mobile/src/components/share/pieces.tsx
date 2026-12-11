import { getActivityType } from '@ascensis/engine';
import { View } from 'react-native';
import { RouteOutline } from '@/components/game/RouteMap';
import { activityIcon, Icon, Text } from '@/components/ui';
import { tr, trMaybe } from '@/lib/i18n';
import { fonts } from '@/theme';
import type { ShareCardData } from './data';
import { accentFor, shaded } from './ink';
import type { Stat } from './logic';

/** What every sticker is given: the session and the width to draw at (designed 360 wide). */
export type StickerProps = { data: ShareCardData; width: number };

/** The sport (or the test) a sticker is about, in the app's language. */
/** A brick or a week is named for itself, not for its first session. */
export const groupName = (data: ShareCardData) => (data.group === 'brick' ? 'Brick' : data.group === 'week' ? 'My week' : null);
export const sportName = (data: ShareCardData) => tr(groupName(data) ?? getActivityType(data.typeKey)?.name ?? data.title);

/** White text with a soft shadow, for a clear background. Never scales with the system's text size: it is part of an image. */
export function Ink({ u, size, font = fonts.bodyBold, spacing = 0, lines = 1, children, style }: { u: number; size: number; font?: string; spacing?: number; lines?: number; children: string | number; style?: object }) {
  return (
    <Text allowFontScaling={false} numberOfLines={lines} style={shaded(u, { fontFamily: font, fontSize: size * u, letterSpacing: spacing * u, color: '#FFFFFF', fontVariant: ['tabular-nums' as const], ...style })}>
      {children}
    </Text>
  );
}

/** A stat's name over its value. */
export function Pair({ stat, u, label = 9, value = 20, align = 'center' }: { stat: Stat; u: number; label?: number; value?: number; align?: 'center' | 'flex-start' }) {
  return (
    <View style={{ alignItems: align }}>
      <Ink u={u} size={label} style={{ opacity: 0.9 }}>{tr(stat.label)}</Ink>
      <Ink u={u} size={value} font={fonts.poster}>{stat.value}</Ink>
    </View>
  );
}

export function SportIcon({ data, u, size }: { data: ShareCardData; u: number; size: number }) {
  // A brick or a week wears the same icon as its Log button, not its first session's sport.
  return <Icon name={data.group === 'brick' ? 'bolt' : data.group === 'week' ? 'scroll' : activityIcon(data.typeKey)} size={size * u} color={accentFor(data)} strokeWidth={1.8} />;
}

/** The route's shape alone in the accent colour. Its ends are already trimmed by the data builder. */
export function RouteLine({ data, width, height, stroke = 3.5, u }: { data: ShareCardData; width: number; height: number; stroke?: number; u: number }) {
  return <RouteOutline route={data.route} width={width} height={height} stroke={accentFor(data)} background="transparent" strokeWidth={stroke * u} markers={false} label={trMaybe('Route')} />;
}
