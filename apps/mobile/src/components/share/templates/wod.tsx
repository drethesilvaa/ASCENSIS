import { View } from 'react-native';
import { Row } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { fonts } from '@/theme';
import { fitHero, heroOf } from '../hero';
import { accentFor, BASE, shaded } from '../ink';
import { BrandMark, WodList } from '../parts';
import { Ink, SportIcon, sportName, type StickerProps } from '../pieces';

/** The day's board: the workout's name, the clock and rounds, then the movements. */
export function WodSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const hero = heroOf(data);
  const name = data.wod?.name;
  const rounds = data.stats.find((s) => s.label === 'Rounds');
  const figures = [hero.value ? `${tr(hero.label)} ${hero.value}${hero.unit ? ` ${tr(hero.unit)}` : ''}` : null, rounds ? `${tr(rounds.label)} ${rounds.value}` : null].filter(Boolean).join('  ·  ');
  return (
    <View style={{ width, padding: 18 * u, gap: 12 * u }}>
      <Row gap={10 * u} align="center">
        <SportIcon data={data} u={u} size={22} />
        <BrandMark u={u} size={1.2} />
      </Row>
      <View>
        {name ? <Ink u={u} size={12} spacing={1.6}>{sportName(data).toUpperCase()}</Ink> : null}
        <Ink u={u} size={fitHero(name ?? sportName(data), '', 40, 324)} font={fonts.poster}>{name ?? sportName(data)}</Ink>
        <Ink u={u} size={14} font={fonts.bodySemiBold}>{figures}</Ink>
      </View>
      {data.wod?.movements.length ? <WodList data={data} u={u} max={9} accent={accentFor(data)} text={shaded(u, { color: '#FFFFFF' })} /> : null}
      {data.highlight ? <Ink u={u} size={12}>{`✦ ${data.highlight}`}</Ink> : null}
    </View>
  );
}
