import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { formatTime } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { dateLocale } from '@/lib/i18n/state';
import { fonts } from '@/theme';
import { BASE } from '../ink';
import { BrandMark } from '../parts';
import { Ink, SportIcon, type StickerProps } from '../pieces';

/** When the session began, in a capsule. */
export function StartTimeSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  return (
    <View style={{ width, padding: 16 * u, alignItems: 'center', gap: 8 * u }}>
      <Ink u={u} size={12} font={fonts.bodySemiBold} spacing={1}>{tr('Start time').toUpperCase()}</Ink>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 * u, paddingHorizontal: 28 * u, height: 82 * u, borderRadius: 41 * u, borderWidth: 1.5 * u, borderColor: '#FFFFFF' }}>
        <SportIcon data={data} u={u} size={38} />
        <Ink u={u} size={46} font={fonts.poster}>{formatTime(data.startedAt)}</Ink>
      </View>
      <BrandMark u={u} size={1.2} center />
    </View>
  );
}

/** The town the session was in, under the sport's icon. */
export function PlaceSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const town = data.place?.town ?? '';
  // Long names get smaller instead of being cut off.
  const size = Math.max(20, Math.min(46, Math.floor(540 / Math.max(1, town.length))));
  return (
    <View style={{ width, padding: 16 * u, alignItems: 'center', gap: 8 * u }}>
      <SportIcon data={data} u={u} size={52} />
      <View style={{ alignItems: 'center' }}>
        <Ink u={u} size={size} font={fonts.poster}>{town}</Ink>
        {data.place?.area ? <Ink u={u} size={13} font={fonts.bodySemiBold}>{data.place.area}</Ink> : null}
      </View>
      <BrandMark u={u} size={1.2} center />
    </View>
  );
}

const TICKET = { width: 190, body: 226, tooth: 12, teeth: 8 };

/** The day of the session on a torn ticket. */
export function ReceiptSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const w = TICKET.width * u;
  const h = (TICKET.body + TICKET.tooth) * u;
  const line = 1.4 * u;
  const step = (w - line) / TICKET.teeth;
  let edge = `M${line / 2},${line / 2} H${w - line / 2} V${TICKET.body * u}`;
  for (let i = TICKET.teeth - 1; i >= 0; i--) edge += ` L${line / 2 + step * (i + 0.5)},${h - line / 2} L${line / 2 + step * i},${TICKET.body * u}`;
  const date = new Date(data.startedAt);
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    <View style={{ width, padding: 16 * u, alignItems: 'center' }}>
      <View style={{ width: w, height: h }}>
        <Svg width={w} height={h} style={{ position: 'absolute' }}>
          <Path d={`${edge} Z`} stroke="#FFFFFF" strokeWidth={line} fill="none" strokeLinejoin="round" />
        </Svg>
        <View style={{ height: TICKET.body * u, alignItems: 'center', justifyContent: 'center', gap: 22 * u }}>
          <BrandMark u={u} size={1.3} center />
          <SportIcon data={data} u={u} size={60} />
          <View style={{ alignItems: 'center' }}>
            <Ink u={u} size={20} font={fonts.poster}>{date.toLocaleDateString(dateLocale(), { weekday: 'long' })}</Ink>
            <Ink u={u} size={12} font={fonts.body}>{`${two(date.getDate())}/${two(date.getMonth() + 1)}`}</Ink>
          </View>
        </View>
      </View>
    </View>
  );
}
