import { View } from 'react-native';
import { Row } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { fonts } from '@/theme';
import { fitHero } from '../hero';
import { BASE } from '../ink';
import type { Stat } from '../logic';
import { BrandMark } from '../parts';
import { Ink, Pair, RouteLine, SportIcon, type StickerProps } from '../pieces';

/** Up to three numbers across the sticker, each in a third of it. */
function Thirds({ stats, u, value = 19 }: { stats: Stat[]; u: number; value?: number }) {
  return (
    // The gap scales with the sticker, and a long number is set smaller: "17,950 kg" is wider than a third.
    <Row gap={4 * u} align="flex-start" style={{ alignSelf: 'stretch' }}>
      {stats.map((s) => <View key={s.label} style={{ flex: 1 }}><Pair stat={s} u={u} value={fitHero(s.value, '', value, 100)} /></View>)}
    </Row>
  );
}

/** The route, the brand, and one row of numbers. */
export function RouteRowSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  return (
    <View style={{ width, padding: 14 * u, alignItems: 'center', gap: 12 * u }}>
      <RouteLine data={data} u={u} width={width - 120 * u} height={250 * u} />
      <BrandMark u={u} size={1.2} center />
      <Thirds stats={data.stats.slice(0, 3)} u={u} />
      <SportIcon data={data} u={u} size={24} />
    </View>
  );
}

/** The route and the brand, nothing else. */
export function RouteSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  return (
    <View style={{ width, padding: 14 * u, alignItems: 'center', gap: 18 * u }}>
      <RouteLine data={data} u={u} width={width - 90 * u} height={290 * u} />
      <BrandMark u={u} size={1.3} center />
    </View>
  );
}

/** Sport and brand over one row of numbers. */
export function RowSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  return (
    <View style={{ width, padding: 16 * u, gap: 14 * u }}>
      <Row gap={10 * u} align="center">
        <SportIcon data={data} u={u} size={22} />
        <BrandMark u={u} size={1.2} />
      </Row>
      <Thirds stats={data.stats.slice(0, 3)} u={u} />
    </View>
  );
}

/** Up to six numbers, three to a row. */
export function GridSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const stats = data.stats.slice(0, 6);
  return (
    <View style={{ width, padding: 16 * u, gap: 14 * u }}>
      <Row gap={10 * u} align="center">
        <SportIcon data={data} u={u} size={22} />
        <BrandMark u={u} size={1.2} />
      </Row>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 * u }}>
        {stats.map((s) => <View key={s.label} style={{ width: (width - 32 * u) / 3 }}><Pair stat={s} u={u} value={18} align="flex-start" /></View>)}
      </View>
    </View>
  );
}

/** The brand over every number, in one centred column. */
export function StackSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  return (
    <View style={{ width, padding: 16 * u, alignItems: 'center', gap: 12 * u }}>
      <BrandMark u={u} size={1.2} center />
      {data.stats.slice(0, 6).map((s) => <Pair key={s.label} stat={s} u={u} label={10} value={26} />)}
    </View>
  );
}

function Capsule({ u, children }: { u: number; children: React.ReactNode }) {
  return <View style={{ height: 30 * u, paddingHorizontal: 11 * u, borderRadius: 15 * u, borderWidth: 1.2 * u, borderColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', gap: 5 * u }}>{children}</View>;
}

const two = (n: number) => String(n).padStart(2, '0');
const longDate = (iso: string) => { const d = new Date(iso); return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`; };

/** Brand, date and numbers as outlined capsules. */
export function CapsulesSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  return (
    <View style={{ width, padding: 14 * u, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 * u }}>
      <Capsule u={u}><BrandMark u={u} center /></Capsule>
      <Capsule u={u}><Ink u={u} size={11.5}>{data.dateLabel ?? longDate(data.startedAt)}</Ink></Capsule>
      <Capsule u={u}><SportIcon data={data} u={u} size={17} /></Capsule>
      {data.stats.slice(0, 6).map((s) => (
        <Capsule key={s.label} u={u}>
          <Ink u={u} size={10} font={fonts.bodySemiBold}>{tr(s.label).toUpperCase()}</Ink>
          <Ink u={u} size={12}>{s.value.toUpperCase()}</Ink>
        </Capsule>
      ))}
    </View>
  );
}
