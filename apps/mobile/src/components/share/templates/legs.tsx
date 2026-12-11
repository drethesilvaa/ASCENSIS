import { View } from 'react-native';
import { Row } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { dateLocale } from '@/lib/i18n/state';
import { fonts } from '@/theme';
import { fitHero, heroOf } from '../hero';
import { accentFor, BASE, shaded } from '../ink';
import { BrandMark, LegList } from '../parts';
import { Ink, sportName, type StickerProps } from '../pieces';

/** A brick session or a logged week: the total time, then each session in order with its distance and time. */
export function LegsSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const hero = heroOf(data);
  const unit = tr(hero.unit);
  const day = data.dateLabel ?? new Date(data.startedAt).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <View style={{ width, padding: 18 * u, gap: 12 * u }}>
      <Row gap={10 * u} align="center">
        <BrandMark u={u} size={1.2} />
      </Row>
      <View>
        <Ink u={u} size={12} spacing={1.6} style={{ color: accentFor(data) }}>{sportName(data).toUpperCase()}</Ink>
        <Row gap={5 * u} align="flex-end">
          <Ink u={u} size={fitHero(hero.value, unit, 56, 310)} font={fonts.poster}>{hero.value}</Ink>
          {unit ? <Ink u={u} size={16} style={{ marginBottom: 8 * u }}>{unit}</Ink> : null}
        </Row>
      </View>
      <LegList data={data} u={u} accent={accentFor(data)} text={shaded(u, { color: '#FFFFFF' })} />
      {data.highlight ? <Ink u={u} size={12}>{`✦ ${data.highlight}`}</Ink> : null}
      <Ink u={u} size={11} spacing={1.2} style={{ opacity: 0.9 }}>{day.toUpperCase()}</Ink>
    </View>
  );
}
