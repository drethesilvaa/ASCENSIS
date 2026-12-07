import { View } from 'react-native';
import { Row } from '@/components/ui';
import { tr, trMaybe } from '@/lib/i18n';
import { fonts } from '@/theme';
import { heroOf } from '../hero';
import { accentFor, BASE, shaded } from '../ink';
import { BrandMark, LiftList } from '../parts';
import { Ink, SportIcon, sportName, type StickerProps } from '../pieces';

/** The workout written out: the session's headline number over its exercises. */
export function LiftsSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const hero = heroOf(data);
  const named = data.title && tr(data.title) !== sportName(data) ? trMaybe(data.title) : sportName(data);
  const rest = hero.rest.filter((s) => s.label === 'Time' || s.label === 'Sets');
  return (
    <View style={{ width, padding: 18 * u, gap: 12 * u }}>
      <Row gap={10 * u} align="center">
        <SportIcon data={data} u={u} size={22} />
        <BrandMark u={u} size={1.2} />
      </Row>
      <View>
        <Ink u={u} size={13} spacing={1.4}>{named.toUpperCase()}</Ink>
        {hero.value ? <Ink u={u} size={38} font={fonts.poster}>{`${hero.value}${hero.unit ? ` ${tr(hero.unit)}` : ''}`}</Ink> : null}
        {rest.length ? <Ink u={u} size={11.5} font={fonts.bodySemiBold}>{rest.map((s) => `${tr(s.label)} ${s.value}`).join('  ·  ')}</Ink> : null}
      </View>
      <LiftList data={data} u={u} max={8} accent={accentFor(data)} text={shaded(u, { color: '#FFFFFF' })} />
      {data.highlight ? <Ink u={u} size={12}>{`✦ ${data.highlight}`}</Ink> : null}
    </View>
  );
}
