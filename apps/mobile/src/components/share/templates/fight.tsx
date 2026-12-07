import { BJJ_KIND_NAMES, bjjSubmissionName, getDiscipline, gradeLabel, ladderStep } from '@ascensis/engine';
import { View } from 'react-native';
import { Belt } from '@/components/game/Belt';
import { MEDAL_NAMES } from '@/components/game/Bjj';
import { Row, Text } from '@/components/ui';
import { tr, trMaybe } from '@/lib/i18n';
import { dateLocale } from '@/lib/i18n/state';
import { fonts } from '@/theme';
import type { ShareCardData } from '../data';
import { fitHero } from '../hero';
import { accentFor, BASE, shaded } from '../ink';
import { BrandMark, Medal, RollTape, RoundTally } from '../parts';
import { Ink, Pair, SportIcon, sportName, type StickerProps } from '../pieces';

const dayOf = (data: ShareCardData) => new Date(data.startedAt).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
const timeOf = (data: ShareCardData) => data.stats.find((s) => s.label === 'Time')?.value;
/** "Open mat · No-gi": what kind of session it was. */
function kindLine(data: ShareCardData): string {
  const b = data.bjj;
  const parts = [b?.kind ? tr(BJJ_KIND_NAMES[b.kind]) : sportName(data), b?.gi ? tr(b.gi === 'gi' ? 'Gi' : 'No-gi') : null];
  return parts.filter(Boolean).join(' · ');
}
/** The belt worn when the session was logged, with its grade written under it. */
function WornBelt({ data, u, width }: { data: ShareCardData; u: number; width: number }) {
  const belt = data.bjj?.belt;
  const discipline = getDiscipline('bjj');
  if (!belt || !discipline || !ladderStep(discipline, belt.stepKey)) return null;
  return (
    <View style={{ alignItems: 'center', gap: 6 * u }}>
      <Belt disciplineKey="bjj" stepKey={belt.stepKey} stripes={belt.stripes} width={width} />
      <Ink u={u} size={12} font={fonts.bodySemiBold}>{trMaybe(gradeLabel(discipline, belt.stepKey, belt.stripes))}</Ink>
    </View>
  );
}

/** Every roll as a bar in the partner's belt colour, the counts, and the favourite finish. */
export function TapeSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const b = data.bjj!;
  const figures = [...data.stats.filter((s) => s.label === 'Rolls' || s.label === 'Subs'), ...data.stats.filter((s) => s.label === 'Time')];
  return (
    <View style={{ width, padding: 18 * u, gap: 12 * u }}>
      <Row gap={10 * u} align="center">
        <SportIcon data={data} u={u} size={22} />
        <BrandMark u={u} size={1.2} />
      </Row>
      <Ink u={u} size={13} spacing={1.4}>{kindLine(data).toUpperCase()}</Ink>
      <RollTape strip={b.strip} u={u} width={width - 36 * u} tall legend={shaded(u, { color: '#FFFFFF', fontFamily: fonts.bodyBold, fontSize: 10 * u })} />
      <Row gap={22 * u} style={{ marginTop: 4 * u }}>
        {figures.map((s) => <Pair key={s.label} stat={{ label: tr(s.label).toUpperCase(), value: s.value }} u={u} label={9.5} value={24} align="flex-start" />)}
      </Row>
      {b.favourite ? <Ink u={u} size={12.5}>{`✦ ${tr('Favourite finish')} · ${tr(bjjSubmissionName(b.favourite))}`}</Ink> : null}
      {b.belt ? <View style={{ alignSelf: 'flex-start' }}><WornBelt data={data} u={u} width={150 * u} /></View> : null}
    </View>
  );
}

/** A competition: the medal, the match record, the event and division. */
export function PodiumSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const c = data.bjj!.competition!;
  const fought = c.won + c.lost > 0;
  const event = c.event?.trim() || tr('Competition');
  return (
    <View style={{ width, padding: 18 * u, alignItems: 'center', gap: 10 * u }}>
      <Medal medal={c.medal} u={u} size={120} center />
      <Ink u={u} size={15} spacing={2.6} style={{ color: accentFor(data) }}>{tr(c.medal ? MEDAL_NAMES[c.medal] : 'Competed').toUpperCase()}</Ink>
      {fought ? (
        <View style={{ alignItems: 'center' }}>
          <Ink u={u} size={74} font={fonts.poster}>{`${c.won}–${c.lost}`}</Ink>
          <Ink u={u} size={11} spacing={1.6}>{tr('Match record').toUpperCase()}</Ink>
        </View>
      ) : null}
      <View style={{ alignItems: 'center' }}>
        <Ink u={u} size={fitHero(event, '', 22, 310)} font={fonts.poster}>{event}</Ink>
        {c.division ? <Ink u={u} size={12.5} font={fonts.bodySemiBold}>{c.division}</Ink> : null}
      </View>
      <Ink u={u} size={11} spacing={1.2} style={{ opacity: 0.9 }}>{`${sportName(data)} · ${dayOf(data)}`.toUpperCase()}</Ink>
      <BrandMark u={u} size={1.2} center />
    </View>
  );
}

/** The belt, large, with its stripes, over the session. */
export function BeltSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const time = timeOf(data);
  return (
    <View style={{ width, padding: 18 * u, alignItems: 'center', gap: 14 * u }}>
      <BrandMark u={u} size={1.2} center />
      <WornBelt data={data} u={u} width={290 * u} />
      <Ink u={u} size={12.5}>{[kindLine(data), time, dayOf(data)].filter(Boolean).join('  ·  ')}</Ink>
    </View>
  );
}

/** What the class worked on, in the athlete's own words. */
export function TechniqueSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const technique = data.bjj?.technique?.trim() ?? '';
  const time = timeOf(data);
  return (
    <View style={{ width, padding: 18 * u, alignItems: 'center', gap: 12 * u }}>
      <SportIcon data={data} u={u} size={28} />
      <Ink u={u} size={12} spacing={2.4} style={{ color: accentFor(data) }}>{tr('Technique of the day').toUpperCase()}</Ink>
      {/* Free text of any length, so it wraps instead of shrinking to nothing. */}
      <Text allowFontScaling={false} numberOfLines={3} style={shaded(u, { fontFamily: fonts.poster, fontSize: 30 * u, lineHeight: 36 * u, color: '#FFFFFF', textAlign: 'center', alignSelf: 'stretch' })}>{technique}</Text>
      <WornBelt data={data} u={u} width={150 * u} />
      <Ink u={u} size={11.5}>{[kindLine(data), time].filter(Boolean).join('  ·  ')}</Ink>
      <BrandMark u={u} size={1.2} center />
    </View>
  );
}

/** Rounds as the number, and as marks counted off. */
export function RoundsSticker({ data, width }: StickerProps) {
  const u = width / BASE;
  const rounds = data.stats.find((s) => s.label === 'Rounds')?.value ?? '';
  const named = data.title && tr(data.title) !== sportName(data) ? data.title : null;
  const time = timeOf(data);
  return (
    <View style={{ width, padding: 18 * u, alignItems: 'center', gap: 10 * u }}>
      <SportIcon data={data} u={u} size={30} />
      <Ink u={u} size={13} spacing={2}>{(named ?? sportName(data)).toUpperCase()}</Ink>
      <View style={{ alignItems: 'center' }}>
        <Ink u={u} size={96} font={fonts.poster}>{rounds}</Ink>
        <Ink u={u} size={13} spacing={2.6} style={{ color: accentFor(data) }}>{tr('Rounds').toUpperCase()}</Ink>
      </View>
      <RoundTally rounds={Number(rounds)} u={u} color="#FFFFFF" width={width - 40 * u} center />
      <Ink u={u} size={12}>{[named ? sportName(data) : null, time, dayOf(data)].filter(Boolean).join('  ·  ')}</Ink>
      {data.highlight ? <Ink u={u} size={12}>{`✦ ${data.highlight}`}</Ink> : null}
      <BrandMark u={u} size={1.2} center />
    </View>
  );
}
