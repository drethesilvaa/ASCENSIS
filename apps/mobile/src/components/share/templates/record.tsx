import { View } from 'react-native';
import { Row } from '@/components/ui';
import { tr, trMaybe } from '@/lib/i18n';
import { dateLocale } from '@/lib/i18n/state';
import { fonts } from '@/theme';
import { fitHero } from '../hero';
import { accentFor, BASE } from '../ink';
import { recordFigure, recordName } from '../logic';
import { BrandMark } from '../parts';
import { Ink, SportIcon, sportName, type StickerProps } from '../pieces';

/** The session's record, large: what was done, the number, and any other records under it. */
export function RecordSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const [first, ...others] = data.records ?? [];
  if (!first) return null;
  const accent = accentFor(data);
  const { subject, measure } = recordName(trMaybe(first.label));
  const figure = recordFigure(first, data.hideWeights);
  const shown = others.slice(0, 3);
  const day = new Date(data.startedAt).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <View style={{ width, padding: 18 * u, alignItems: 'center', gap: 10 * u }}>
      <SportIcon data={data} u={u} size={30} />
      <Ink u={u} size={13} spacing={2.6} style={{ color: accent }}>{`✦ ${tr('New record').toUpperCase()}`}</Ink>
      <View style={{ alignItems: 'center' }}>
        <Ink u={u} size={fitHero(subject, '', 28, 300)} font={fonts.poster}>{subject}</Ink>
        {measure ? <Ink u={u} size={13} font={fonts.bodySemiBold}>{measure}</Ink> : null}
      </View>
      {figure ? (
        <Row gap={6 * u} align="flex-end">
          <Ink u={u} size={fitHero(figure.value, figure.unit, 86, 310)} font={fonts.poster}>{figure.value}</Ink>
          {figure.unit ? <Ink u={u} size={20} style={{ marginBottom: 12 * u }}>{figure.unit}</Ink> : null}
        </Row>
      ) : null}
      {shown.map((r) => {
        const other = recordFigure(r, data.hideWeights);
        return <Ink key={r.label} u={u} size={12}>{[trMaybe(r.label), other ? `${other.value} ${other.unit}`.trim() : null].filter(Boolean).join('  ·  ')}</Ink>;
      })}
      {others.length > shown.length ? <Ink u={u} size={11.5}>{trMaybe(`+${others.length - shown.length} more`)}</Ink> : null}
      <Ink u={u} size={11} spacing={1.2} style={{ opacity: 0.9 }}>{`${sportName(data)} · ${day}`.toUpperCase()}</Ink>
      <BrandMark u={u} size={1.2} center />
    </View>
  );
}
