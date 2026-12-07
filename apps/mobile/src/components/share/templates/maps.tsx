import { getActivityType } from '@ascensis/engine';
import { Image, Platform, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { AscensisLogo } from '@/components/art/AscensisLogo';
import { Row, Text } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { SHARE_FORMATS, type ShareFormat } from '@/services/shareImage';
import { fonts } from '@/theme';
import type { ShareCardData } from '../data';
import { fitStat } from '../hero';
import { accentFor, BASE, INK } from '../ink';
import { fitLabel, tileLabel, type MapFrame } from '../logic';

export type MapLook = 'map' | 'mapCard';

const CARD_INSET = 24;

/** The size of the map picture a design needs, and where the route goes in it (design points). */
export function mapPicture(look: MapLook, format: ShareFormat): { width: number; height: number; frame: MapFrame } {
  const story = format === 'story';
  const full = Math.round(BASE * (SHARE_FORMATS[format].height / SHARE_FORMATS[format].width));
  // The full map keeps its upper third for the title and numbers.
  if (look === 'map') return { width: BASE, height: full, frame: { width: 0.76, height: story ? 0.42 : 0.4, centerY: story ? 0.62 : 0.65 } };
  return { width: BASE - CARD_INSET * 2, height: story ? 330 : 214, frame: { width: 0.8, height: 0.74, centerY: 0.5 } };
}

type Props = { data: ShareCardData; format: ShareFormat; width: number; mapUri: string; onLoad?: () => void };

const titles = (data: ShareCardData) => {
  const type = getActivityType(data.typeKey)?.name;
  return data.title !== (type ?? data.title) ? data.title : tr(type ?? data.title);
};

const T = ({ u, size, font = fonts.bodySemiBold, color = INK.text, spacing = 0, lines = 1, children, style }: { u: number; size: number; font?: string; color?: string; spacing?: number; lines?: number; children: string; style?: object }) => (
  <Text allowFontScaling={false} numberOfLines={lines} style={[{ fontFamily: font, fontSize: size * u, letterSpacing: spacing * u, color, fontVariant: ['tabular-nums' as const] }, style]}>{children}</Text>
);

/** The first three numbers of the session, side by side. */
function Numbers({ data, u, room }: { data: ShareCardData; u: number; room: number }) {
  const stats = data.stats.slice(0, 3);
  if (!stats.length) return null;
  return (
    <Row gap={10 * u} align="flex-start">
      {stats.map((s) => {
        const column = (room - 10 * u * (stats.length - 1)) / stats.length;
        const { value, unit, size } = fitStat(s.value, 24 * u, column);
        const name = tr(tileLabel(s.label)).toUpperCase();
        const label = fitLabel(name, 9.5, 1.3, column / u);
        return (
          <View key={s.label} style={{ flex: 1 }}>
            <T u={u} size={label.size} color={INK.muted} spacing={label.spacing}>{name}</T>
            <Text allowFontScaling={false} numberOfLines={1} style={{ fontFamily: fonts.poster, fontSize: size, lineHeight: 29 * u, color: INK.text, fontVariant: ['tabular-nums'] }}>
              {value}{unit ? <Text allowFontScaling={false} style={{ fontSize: size * 0.55, color: INK.muted }}>{` ${unit}`}</Text> : null}
            </Text>
          </View>
        );
      })}
    </Row>
  );
}

/**
 * Whose map data this is, on Android. Both platforms' pictures carry the map
 * maker's own mark, bottom left, which nothing here covers; on iOS that is enough.
 */
function Attribution({ u }: { u: number }) {
  if (Platform.OS !== 'android') return null;
  return (
    <View style={{ position: 'absolute', right: 8 * u, bottom: 7 * u, paddingHorizontal: 6 * u, paddingVertical: 2 * u, borderRadius: 4 * u, backgroundColor: 'rgba(13,11,20,0.7)' }}>
      <T u={u} size={8} font={fonts.bodyMedium}>Map data © Google</T>
    </View>
  );
}

function Brand({ u }: { u: number }) {
  return (
    <Row gap={7 * u} align="center">
      <AscensisLogo size={22 * u} color="#FFFFFF" />
      <T u={u} size={11} font={fonts.wordmark} spacing={2.8}>ASCENSIS</T>
    </Row>
  );
}

/** The map is the whole card, the title and numbers over its shaded top. */
export function FullMapCard({ data, format, width, mapUri, onLoad }: Props) {
  const u = width / BASE;
  const picture = mapPicture('map', format);
  const height = picture.height * u;
  const pad = 24 * u;
  const padTop = (format === 'story' ? 54 : 22) * u;
  return (
    <View style={{ width, height, backgroundColor: INK.bg, overflow: 'hidden' }}>
      <Image source={{ uri: mapUri }} onLoad={onLoad} style={{ position: 'absolute', width, height }} />
      <Svg width={width} height={height * 0.42} style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id="mapTop" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={INK.bg} stopOpacity={0.96} />
            <Stop offset="0.65" stopColor={INK.bg} stopOpacity={0.82} />
            <Stop offset="1" stopColor={INK.bg} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={width} height={height * 0.42} fill="url(#mapTop)" />
      </Svg>
      <View style={{ paddingTop: padTop, paddingHorizontal: pad, gap: 10 * u }}>
        <Row gap={8 * u} align="center">
          <View style={{ flex: 1 }}><Brand u={u} /></View>
          <T u={u} size={10.5} color={INK.muted} spacing={1.4}>{formatDate(data.startedAt, false).toUpperCase()}</T>
        </Row>
        <T u={u} size={22} font={fonts.display} lines={2}>{titles(data)}</T>
        <Numbers data={data} u={u} room={width - pad * 2} />
      </View>
      <Attribution u={u} />
    </View>
  );
}

/** A card in the brand's night colours with the map set into it. */
export function BrandedMapCard({ data, format, width, mapUri, onLoad }: Props) {
  const u = width / BASE;
  const story = format === 'story';
  const height = mapPicture('map', format).height * u;
  const picture = mapPicture('mapCard', format);
  const pad = CARD_INSET * u;
  const accent = accentFor(data);
  return (
    <View style={{ width, height, backgroundColor: INK.bg, overflow: 'hidden', paddingHorizontal: pad, paddingVertical: (story ? 54 : 18) * u, justifyContent: 'space-between' }}>
      <Brand u={u} />
      <View>
        <T u={u} size={11} font={fonts.bodyBold} color={accent} spacing={1.8}>{formatDate(data.startedAt, false).toUpperCase()}</T>
        <T u={u} size={story ? 28 : 22} font={fonts.display} lines={story ? 2 : 1}>{titles(data)}</T>
      </View>
      <View style={{ width: picture.width * u, height: picture.height * u, borderRadius: 18 * u, overflow: 'hidden', borderWidth: 1, borderColor: INK.line }}>
        <Image source={{ uri: mapUri }} onLoad={onLoad} style={{ width: '100%', height: '100%' }} />
        <Attribution u={u} />
      </View>
      <Numbers data={data} u={u} room={width - pad * 2} />
      <Row gap={10 * u} align="center" style={{ paddingTop: 10 * u, borderTopWidth: 1, borderTopColor: INK.line }}>
        <View style={{ flex: 1 }}>
          <T u={u} size={13}>{data.athlete?.name ?? tr('Join me in Ascensis')}</T>
          <T u={u} size={10.5} font={fonts.body} color={INK.muted}>{data.athlete?.rank ?? tr('Train. Level up. Ascend.')}</T>
        </View>
        {(data.xp ?? 0) > 0 ? <T u={u} size={15} font={fonts.poster} color={accent}>{`+${data.xp} XP`}</T> : null}
      </Row>
    </View>
  );
}
