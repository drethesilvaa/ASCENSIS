import { View } from 'react-native';
import { Row, Text } from '@/components/ui';
import { formatClock } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { dateLocale } from '@/lib/i18n/state';
import { fonts } from '@/theme';
import { fitHero, heroOf } from '../hero';
import { accentFor, BASE, shaded } from '../ink';
import { BrandMark, RollTape } from '../parts';
import { Ink, Pair, RouteLine, sportName, type StickerProps } from '../pieces';

/** One giant number with the rest in a row under it, like a stats sticker. */
export function BoldSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const pad = 18 * u;
  const hero = heroOf(data);
  const heroSize = fitHero(hero.value, tr(hero.unit), 100 * u, width - pad * 2);
  const tape = data.bjj && !data.bjj.competition && data.bjj.strip.length > 0 ? data.bjj.strip : null;
  return (
    <View style={{ width, padding: pad }}>
      <BrandMark u={u} />
      <Ink u={u} size={12} spacing={2} style={{ marginTop: 12 * u }}>{(data.wod?.name ?? sportName(data)).toUpperCase()}</Ink>
      {hero.value ? (
        <Row gap={5 * u} align="flex-end">
          <Text allowFontScaling={false} numberOfLines={1} style={shaded(u, { fontFamily: fonts.poster, fontSize: heroSize, lineHeight: heroSize * 1.04, letterSpacing: -heroSize * (hero.value.includes('–') ? 0.01 : 0.045), paddingRight: heroSize * 0.06, color: '#FFFFFF', fontVariant: ['tabular-nums'] })}>{hero.value}</Text>
          {hero.unit ? <Text allowFontScaling={false} style={shaded(u, { fontFamily: fonts.bodyBold, fontSize: heroSize * 0.24, color: '#FFFFFF', marginBottom: heroSize * 0.16, marginLeft: -heroSize * 0.06 })}>{tr(hero.unit)}</Text> : null}
        </Row>
      ) : null}
      {hero.label && hero.unit !== tr(hero.label).toLowerCase() ? <Ink u={u} size={11} spacing={1.6}>{tr(hero.label).toUpperCase()}</Ink> : null}
      {tape ? <RollTape strip={tape} u={u * 0.8} width={(width - pad * 2) / 0.8} tall={false} legend={shaded(u, { color: '#FFFFFF', fontFamily: fonts.bodyBold, fontSize: 10 * u })} /> : null}
      {hero.rest.length > 0 ? (
        <Row gap={18 * u} style={{ marginTop: 14 * u }}>
          {hero.rest.slice(0, 3).map((s) => <Pair key={s.label} stat={{ label: tr(s.label).toUpperCase(), value: s.value }} u={u} label={9.5} value={22} align="flex-start" />)}
        </Row>
      ) : null}
      {data.highlight ? <Ink u={u} size={12.5} style={{ marginTop: 12 * u }}>{`✦ ${data.highlight}`}</Ink> : null}
    </View>
  );
}

/** The three numbers that matter, large and stacked over the route's shape. */
export function BigSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  return (
    <View style={{ width, padding: 18 * u, alignItems: 'center' }}>
      {data.stats.slice(0, 3).map((s) => (
        <View key={s.label} style={{ marginBottom: 14 * u }}>
          <Pair stat={s} u={u} label={15} value={40} />
        </View>
      ))}
      {data.route ? <View style={{ marginBottom: 6 * u }}><RouteLine data={data} u={u} width={150 * u} height={130 * u} stroke={3} /></View> : null}
      <BrandMark u={u} size={1.2} center />
    </View>
  );
}

type SplitRow = { mark: string; pace: number };

/** Long runs are shown in 5 km blocks, so a half or a marathon still fits a story. */
function splitRows(data: StickerProps['data']): SplitRow[] {
  const splits = data.splits ?? [];
  if (splits.length <= 15) {
    const rows = splits.map((s, i) => ({ mark: String(i + 1), pace: s }));
    const part = data.lastPart;
    return part ? [...rows, { mark: part.km.toLocaleString(dateLocale(), { maximumFractionDigits: 1, minimumFractionDigits: 1 }), pace: part.secPerKm }] : rows;
  }
  const rows: SplitRow[] = [];
  for (let i = 0; i + 5 <= splits.length; i += 5) rows.push({ mark: String(i + 5), pace: splits.slice(i, i + 5).reduce((a, b) => a + b, 0) / 5 });
  return rows;
}

/** Per-km splits as bars: the faster the kilometre, the longer its bar. */
export function SplitsSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const rows = splitRows(data);
  const blocks = (data.splits?.length ?? 0) > 15;
  const fastest = Math.min(...rows.map((r) => r.pace));
  const slowest = Math.max(...rows.map((r) => r.pace));
  const accent = accentFor(data);
  const barRoom = width - 36 * u - 28 * u - 52 * u;
  return (
    <View style={{ width, padding: 18 * u }}>
      <Ink u={u} size={21} style={{ marginBottom: 12 * u }}>{tr(blocks ? 'Splits per 5 km' : 'Splits per km')}</Ink>
      {rows.map((r) => {
        const share = slowest === fastest ? 1 : 0.4 + 0.6 * ((slowest - r.pace) / (slowest - fastest));
        return (
          <Row key={r.mark} gap={0} align="center" style={{ height: 19 * u }}>
            <Ink u={u} size={11} style={{ width: 28 * u }}>{r.mark}</Ink>
            <View style={{ width: barRoom }}>
              <View style={{ width: barRoom * share, height: 8 * u, borderRadius: 4 * u, backgroundColor: accent, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 6 * u, shadowOffset: { width: 0, height: 1 * u } }} />
            </View>
            <Ink u={u} size={11} style={{ width: 52 * u, textAlign: 'right' }}>{formatClock(r.pace)}</Ink>
          </Row>
        );
      })}
      <View style={{ marginTop: 12 * u }}><BrandMark u={u} center /></View>
    </View>
  );
}
