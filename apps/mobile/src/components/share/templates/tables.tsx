import { StyleSheet, View } from 'react-native';
import { Row } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { fonts } from '@/theme';
import { BASE } from '../ink';
import type { Stat } from '../logic';
import { BrandMark } from '../parts';
import { Ink, Pair, RouteLine, type StickerProps } from '../pieces';

/** Name, a line of dots, value. */
function DottedTable({ stats, u }: { stats: Stat[]; u: number }) {
  return (
    <View style={{ alignSelf: 'stretch', gap: 3 * u }}>
      {stats.map((s) => (
        <Row key={s.label} gap={4 * u} align="flex-end">
          <Ink u={u} size={11.5} font={fonts.bodySemiBold}>{tr(s.label)}</Ink>
          {/* More dots than fit; the row clips them. */}
          <View style={{ flex: 1, height: 15 * u, overflow: 'hidden' }}>
            <Ink u={u} size={11.5} style={{ width: 800 * u }}>{'.'.repeat(160)}</Ink>
          </View>
          <Ink u={u} size={11.5} font={fonts.bodySemiBold}>{s.value}</Ink>
        </Row>
      ))}
    </View>
  );
}

export function TableSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  return (
    <View style={{ width, padding: 18 * u, gap: 10 * u }}>
      <BrandMark u={u} size={1.4} />
      <DottedTable stats={data.stats.slice(0, 6)} u={u} />
    </View>
  );
}

export function RouteTableSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  return (
    <View style={{ width, padding: 18 * u, gap: 10 * u }}>
      <View style={{ alignItems: 'center' }}><RouteLine data={data} u={u} width={width - 70 * u} height={320 * u} /></View>
      <BrandMark u={u} size={1.4} />
      <DottedTable stats={data.stats.slice(0, 6)} u={u} />
    </View>
  );
}

/** The route drawn large behind a column of numbers. */
export function RouteStackSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const stats = data.stats.slice(0, 6);
  const height = Math.max(380, 70 + stats.length * 60) * u;
  return (
    <View style={{ width, height, alignItems: 'center', justifyContent: 'center' }}>
      <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
        <RouteLine data={data} u={u} width={width - 60 * u} height={height - 8 * u} stroke={4} />
      </View>
      <View style={{ alignItems: 'center', gap: 10 * u }}>
        <BrandMark u={u} size={1.2} center />
        {stats.map((s) => <Pair key={s.label} stat={s} u={u} label={10} value={25} />)}
      </View>
    </View>
  );
}

const SIDE = { height: 560, band: 46 };

/**
 * Numbers running up the right edge, read with the head tilted left, and the
 * brand top left. The middle stays clear for the athlete's photo, or the route.
 */
function Side({ data, width, withRoute }: StickerProps & { withRoute: boolean }) {
  const u = width / BASE;
  const height = SIDE.height * u;
  const long = height - 40 * u;
  const band = SIDE.band * u;
  const stats = data.stats.slice(0, 6);
  // Two lines of up to three columns, as a footer turned on its side.
  const columns = [0, 1, 2].map((i) => [stats[i], stats[i + 3]].filter((s): s is Stat => !!s)).filter((c) => c.length > 0);
  const centreX = width - 18 * u - band / 2;
  return (
    <View style={{ width, height }}>
      <View style={{ position: 'absolute', top: 22 * u, left: 18 * u }}><BrandMark u={u} size={1.4} /></View>
      {withRoute ? (
        <View style={{ position: 'absolute', top: 80 * u, left: 24 * u }}>
          <RouteLine data={data} u={u} width={width - 120 * u} height={height - 120 * u} />
        </View>
      ) : null}
      {/* Laid out lying down, then turned a quarter about its centre. */}
      <View style={{ position: 'absolute', width: long, height: band, left: centreX - long / 2, top: height / 2 - band / 2, transform: [{ rotate: '-90deg' }], flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        {columns.map((column) => (
          <View key={column[0]!.label} style={{ gap: 3 * u }}>
            {column.map((s) => (
              <Row key={s.label} gap={8 * u} align="center">
                <Ink u={u} size={10.5} font={fonts.bodySemiBold}>{tr(s.label)}</Ink>
                <Ink u={u} size={12.5} font={fonts.poster}>{s.value}</Ink>
              </Row>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

export const SideSticker = (props: StickerProps) => <Side {...props} withRoute={false} />;
export const RouteSideSticker = (props: StickerProps) => <Side {...props} withRoute />;
