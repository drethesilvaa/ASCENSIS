import { BJJ_AREA_NAMES, BJJ_AREAS, BJJ_KIND_NAMES, bjjSubmissionName, getDiscipline, ladderStep, type BjjArea, type BjjAreaCounts, type BjjGi, type BjjMedal, type BjjRollOutcome, type PublicBjj } from '@ascensis/engine';
import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, G, Line, Path, Pattern, Rect } from 'react-native-svg';
import { Dotted, Row, Segmented, T } from '@/components/ui';
import { trMaybe } from '@/lib/i18n';
import { colors, isDark, radius, space } from '@/theme';
import { Belt } from './Belt';

/**
 * Brazilian Jiu-Jitsu pieces: the gi / no-gi band with the belt worn that
 * day, the strip of rolls, the submission body map and the competition
 * podium. Everything here reads `PublicBjj`, so it never needs a partner.
 */

const BJJ = getDiscipline('bjj');
/** The ladder colour of a belt, for chips and accents. */
export const beltColour = (stepKey: string | null | undefined): string | null => (BJJ && stepKey ? ladderStep(BJJ, stepKey)?.look?.base ?? null : null);

export const MEDAL_COLOURS: Record<BjjMedal, string> = { gold: '#D4A72C', silver: '#A9B0B8', bronze: '#B87333' };
export const MEDAL_NAMES: Record<BjjMedal, string> = { gold: 'Gold', silver: 'Silver', bronze: 'Bronze' };
export const OUTCOME_COLOURS: Record<BjjRollOutcome, string> = { win: colors.success, loss: colors.danger, even: colors.lineStrong };

/** A strip of woven gi cloth or rashguard panels, with the belt laid across it. */
export function BjjBand({ gi, belt, height = 44, label }: { gi: BjjGi | null; belt: PublicBjj['belt']; height?: number; label?: string }) {
  const [width, setWidth] = useState(0);
  const nogi = gi === 'nogi';
  const ground = nogi ? (isDark ? '#17161F' : '#DAD7E6') : isDark ? '#E7E2D6' : '#F4F0E6';
  const weave = nogi ? (isDark ? '#2B2838' : '#C6C2D8') : isDark ? '#CFC8B8' : '#DDD6C5';
  const ink = nogi ? (isDark ? '#EEEAF2' : '#2A2836') : '#1B1A24';
  const id = `bjj-${gi ?? 'none'}-${height}`;
  return (
    <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: ground }} accessible accessibilityLabel={trMaybe(label ?? (nogi ? 'No-gi' : gi === 'gi' ? 'Gi' : 'Jiu-jitsu'))}>
      {width > 0 ? (
        <Svg width={width} height={height} style={{ position: 'absolute' }}>
          <Defs>
            {nogi ? (
              <Pattern id={id} width={18} height={18} patternUnits="userSpaceOnUse" patternTransform="rotate(-30)">
                <Rect x={0} y={0} width={6} height={18} fill={weave} />
              </Pattern>
            ) : (
              // Pearl weave: little crossed threads.
              <Pattern id={id} width={6} height={6} patternUnits="userSpaceOnUse">
                <Line x1={0} y1={3} x2={6} y2={3} stroke={weave} strokeWidth={1} />
                <Line x1={3} y1={0} x2={3} y2={6} stroke={weave} strokeWidth={1} />
              </Pattern>
            )}
          </Defs>
          <Rect x={0} y={0} width={width} height={height} fill={`url(#${id})`} />
        </Svg>
      ) : null}
      <Row style={{ flex: 1, paddingHorizontal: space.md }} gap={space.md}>
        <T variant="label" color={ink} style={{ letterSpacing: 1.5 }}>{nogi ? 'NO-GI' : gi === 'gi' ? 'GI' : 'BJJ'}</T>
        <View style={{ flex: 1 }} />
        {belt ? <Belt disciplineKey="bjj" stepKey={belt.stepKey} stripes={belt.stripes} width={Math.min(150, Math.max(90, width * 0.42))} /> : null}
      </Row>
    </View>
  );
}

/** One chip per roll: the partner's belt colour, with a bar for how it went. */
export function RollStrip({ strip, size = 22 }: { strip: PublicBjj['strip']; size?: number }) {
  if (strip.length === 0) return null;
  const wins = strip.filter((s) => s.outcome === 'win').length;
  const losses = strip.filter((s) => s.outcome === 'loss').length;
  return (
    <View accessible accessibilityLabel={trMaybe(`${strip.length} rolls: ${wins} won, ${losses} lost`)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      {strip.map((s, i) => {
        const fill = beltColour(s.belt) ?? colors.surfaceSunken;
        return (
          <View key={i} style={{ width: size, height: size + 5, borderRadius: 5, overflow: 'hidden', borderWidth: 1, borderColor: colors.line, backgroundColor: fill }}>
            <View style={{ flex: 1 }} />
            <View style={{ height: 5, backgroundColor: OUTCOME_COLOURS[s.outcome] }} />
          </View>
        );
      })}
    </View>
  );
}

/** "6 rolls · 3 subs · Rear naked choke", the BJJ headline for a card. */
export function bjjHeadline(b: PublicBjj): string[] {
  const parts: string[] = [];
  if (b.rolls) parts.push(b.rolls === 1 ? '1 roll' : `${b.rolls} rolls`);
  if (b.subs) parts.push(b.subs === 1 ? '1 sub' : `${b.subs} subs`);
  if (b.favourite) parts.push(bjjSubmissionName(b.favourite));
  return parts;
}

/** The medal, the event and the match record. */
export function CompetitionPodium({ competition, compact = false }: { competition: NonNullable<PublicBjj['competition']>; compact?: boolean }) {
  const medal = competition.medal;
  const tint = medal ? MEDAL_COLOURS[medal] : colors.lineStrong;
  const size = compact ? 40 : 64;
  return (
    <Row gap={space.md} style={{ padding: compact ? space.sm : space.md, borderRadius: radius.md, borderWidth: 1, borderColor: tint, backgroundColor: colors.surfaceRaised }}>
      <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityLabel={trMaybe(medal ? `${MEDAL_NAMES[medal]} medal` : 'Competed')}>
        <Path d="M20 4 L32 26 L44 4 Z" fill={colors.danger} opacity={0.85} />
        <Circle cx={32} cy={40} r={20} fill={tint} />
        <Circle cx={32} cy={40} r={14} fill="none" stroke="#FFFFFF" strokeOpacity={0.55} strokeWidth={2} />
        {medal ? <Path d="M32 31 l3 6.2 6.8 1 -4.9 4.8 1.2 6.8 -6.1 -3.2 -6.1 3.2 1.2 -6.8 -4.9 -4.8 6.8 -1 Z" fill="#FFFFFF" fillOpacity={0.85} /> : null}
      </Svg>
      <View style={{ flex: 1 }}>
        <T variant={compact ? 'bodyStrong' : 'heading'} numberOfLines={1}>{competition.event || 'Competition'}</T>
        {competition.division ? <T variant="tiny" numberOfLines={1}>{competition.division}</T> : null}
        <T variant="small" style={{ marginTop: 2 }}>
          {medal ? `${MEDAL_NAMES[medal]} · ` : ''}{competition.won}–{competition.lost}
        </T>
      </View>
    </Row>
  );
}

/** Joint positions on a 100×200 front figure. */
const SPOTS: Record<BjjArea, { x: number; y: number }[]> = {
  neck: [{ x: 50, y: 33 }],
  shoulder: [{ x: 32, y: 44 }, { x: 68, y: 44 }],
  elbow: [{ x: 25, y: 76 }, { x: 75, y: 76 }],
  wrist: [{ x: 21, y: 100 }, { x: 79, y: 100 }],
  knee: [{ x: 42, y: 146 }, { x: 58, y: 146 }],
  ankle: [{ x: 42, y: 184 }, { x: 58, y: 184 }],
};

/**
 * Where you finish people and where you get caught: a figure with a glowing
 * ring on each joint, brighter the more it has been attacked.
 */
export function SubmissionMap({ areas, width = 120, initial = 'finish', finishOnly = false, emptyText }: { areas: BjjAreaCounts; width?: number; initial?: 'finish' | 'caught'; /** Someone else's map: their finishes only, no toggle. */ finishOnly?: boolean; emptyText?: string }) {
  const [picked, setMode] = useState<'finish' | 'caught'>(initial);
  const mode = finishOnly ? 'finish' : picked;
  const counts = areas[mode];
  const max = Math.max(0, ...BJJ_AREAS.map((a) => counts[a] ?? 0));
  const tint = mode === 'finish' ? colors.gold : colors.danger;
  const body = isDark ? colors.surfaceSunken : colors.line;
  const list = BJJ_AREAS.filter((a) => (counts[a] ?? 0) > 0).sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0));
  return (
    <View>
      {finishOnly ? null : <Segmented options={[{ value: 'finish', label: 'Where I finish' }, { value: 'caught', label: 'Where I get caught' }]} value={mode} onChange={setMode} />}
      <Row align="flex-start" gap={space.lg} style={{ marginTop: finishOnly ? 0 : space.md }}>
        <Svg width={width} height={width * 2} viewBox="0 0 100 200" accessibilityLabel={trMaybe(finishOnly ? 'Body map of their finishes' : mode === 'finish' ? 'Body map of your finishes' : 'Body map of the submissions that caught you')}>
          <G fill={body}>
            <Circle cx={50} cy={16} r={11} />
            <Rect x={45} y={26} width={10} height={10} rx={3} />
            <Path d="M30 38 Q50 34 70 38 L66 98 Q50 104 34 98 Z" />
            <Path d="M30 39 Q22 42 22 52 L19 101 L25 102 L30 60 Z" />
            <Path d="M70 39 Q78 42 78 52 L81 101 L75 102 L70 60 Z" />
            <Path d="M35 98 Q50 106 65 98 L62 188 L54 188 L50 112 L46 188 L38 188 Z" />
          </G>
          {BJJ_AREAS.map((area) => {
            const n = counts[area] ?? 0;
            const strength = max > 0 ? n / max : 0;
            return SPOTS[area].map((p, i) => (
              <G key={`${area}${i}`}>
                {n > 0 ? <Circle cx={p.x} cy={p.y} r={6 + strength * 7} fill={tint} opacity={0.18 + strength * 0.25} /> : null}
                <Circle cx={p.x} cy={p.y} r={3.6} fill={n > 0 ? tint : colors.lineStrong} opacity={n > 0 ? 0.55 + strength * 0.45 : 0.6} />
              </G>
            ));
          })}
        </Svg>
        <View style={{ flex: 1, paddingTop: space.sm }}>
          {list.length === 0 ? (
            <T variant="small">{emptyText ?? (mode === 'finish' ? 'Log the submissions you hit and they light up here.' : 'Nothing has caught you yet. Or you have not logged it.')}</T>
          ) : list.map((area) => (
            <Row key={area} style={{ paddingVertical: space.xs }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: tint, opacity: 0.4 + ((counts[area] ?? 0) / max) * 0.6 }} />
              <T variant="body" style={{ flex: 1 }}>{BJJ_AREA_NAMES[area]}</T>
              <T variant="bodyStrong">{counts[area]}</T>
            </Row>
          ))}
        </View>
      </Row>
    </View>
  );
}

/** The BJJ part of a session card: band, rolls, headline, and the podium for a competition. */
export function BjjPostBlock({ bjj }: { bjj: PublicBjj }) {
  const headline = bjjHeadline(bjj);
  return (
    <View style={{ marginTop: space.md, gap: space.sm }}>
      <BjjBand gi={bjj.gi} belt={bjj.belt} height={36} />
      {/* The kind on its own line: inside a composed label "Open mat" would be read as "Open {0}". */}
      {bjj.kind && bjj.kind !== 'class' && bjj.kind !== 'competition' ? <T variant="label" color={colors.lume}>{BJJ_KIND_NAMES[bjj.kind]}</T> : null}
      {bjj.competition ? <CompetitionPodium competition={bjj.competition} compact /> : null}
      {bjj.strip.length ? <RollStrip strip={bjj.strip} size={18} /> : null}
      {headline.length ? <T variant="small" color={colors.text}><Dotted parts={headline} /></T> : null}
      {bjj.technique ? <T variant="tiny">Technique: {bjj.technique}</T> : null}
    </View>
  );
}
