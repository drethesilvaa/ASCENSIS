import { getActivityType } from '@ascensis/engine';
import { View } from 'react-native';
import { Row, Text } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { dateLocale } from '@/lib/i18n/state';
import { fonts } from '@/theme';
import { fitHero, heroOf } from '../hero';
import { accentFor, BASE, shaded } from '../ink';
import { BrandMark } from '../parts';
import { Ink, Pair, SportIcon, sportName, type StickerProps } from '../pieces';

/**
 * The sport, large, under the session's own name: for the sessions that have
 * little else to show than their time and the XP they earned.
 */
export function SportSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const accent = accentFor(data);
  const sport = sportName(data);
  const named = !data.group && data.title !== (getActivityType(data.typeKey)?.name ?? data.title) ? data.title.trim() : '';
  const hero = heroOf(data);
  const unit = tr(hero.unit);
  const figures = [...hero.rest.slice(0, 2), ...((data.xp ?? 0) > 0 ? [{ label: 'XP', value: `+${data.xp}` }] : [])];
  const day = data.dateLabel ?? new Date(data.startedAt).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <View style={{ width, padding: 18 * u, alignItems: 'center', gap: 12 * u }}>
      <SportIcon data={data} u={u} size={96} />
      {named ? <Ink u={u} size={12.5} spacing={2.4} style={{ color: accent }}>{sport.toUpperCase()}</Ink> : null}
      {/* A name of any length, so it wraps instead of shrinking to nothing. */}
      <Text allowFontScaling={false} numberOfLines={2} style={shaded(u, { fontFamily: fonts.poster, fontSize: 34 * u, lineHeight: 40 * u, color: '#FFFFFF', textAlign: 'center', alignSelf: 'stretch' })}>{named || sport}</Text>
      {hero.value ? (
        <View style={{ alignItems: 'center' }}>
          <Row gap={5 * u} align="flex-end">
            <Ink u={u} size={fitHero(hero.value, unit, 64, 310)} font={fonts.poster}>{hero.value}</Ink>
            {unit ? <Ink u={u} size={18} style={{ marginBottom: 9 * u }}>{unit}</Ink> : null}
          </Row>
          {hero.label && unit !== tr(hero.label).toLowerCase() ? <Ink u={u} size={10.5} spacing={1.6}>{tr(hero.label).toUpperCase()}</Ink> : null}
        </View>
      ) : null}
      {figures.length ? (
        <Row gap={24 * u}>
          {figures.map((s) => <Pair key={s.label} stat={s} u={u} label={9.5} value={22} />)}
        </Row>
      ) : null}
      {data.highlight ? <Ink u={u} size={12}>{`✦ ${data.highlight}`}</Ink> : null}
      <Ink u={u} size={11} spacing={1.2} style={{ opacity: 0.9 }}>{day.toUpperCase()}</Ink>
      <BrandMark u={u} size={1.2} center />
    </View>
  );
}
