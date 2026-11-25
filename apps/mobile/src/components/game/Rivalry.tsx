import { View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import type { RivalryView } from '@/api/types';
import { Row, T } from '@/components/ui';
import { dateLocale } from '@/lib/i18n';
import { colors, space } from '@/theme';

/** You are gold, your rival violet, everywhere a rivalry is drawn. */
export const RIVAL_COLORS = { me: colors.gold, rival: colors.lume } as const;

const round1 = (v: number) => Math.round(v * 10) / 10;

/** A score with its unit: "12.5%", "4 days", "1 day", "340 XP", "95 min". */
export function formatRivalryScore(r: Pick<RivalryView, 'unit'>, value: number): string {
  const v = round1(value);
  if (r.unit === '%') return `${v}%`;
  if (r.unit === 'days') return v === 1 ? '1 day' : `${v} days`;
  return r.unit ? `${v} ${r.unit}` : String(v);
}

/** "1 day left", "4 days left", "Last day". */
export function daysLeftLabel(days: number): string {
  if (days <= 1) return 'Last day';
  return `${days} days left`;
}

/** One short label for where a rivalry stands. */
export function rivalryStatusLabel(r: RivalryView, perspective: 'me' | 'card' = 'card'): string {
  switch (r.status) {
    case 'completed':
      if (perspective === 'me') return r.outcome === 'won' ? 'You won' : r.outcome === 'lost' ? 'Your rival won' : 'A draw';
      return r.outcome === 'won' ? 'Victory' : r.outcome === 'lost' ? 'Defeat' : 'A draw';
    case 'active':
      if (r.settling) return 'Settling the result';
      if (r.notStarted) return 'Starts tomorrow';
      return daysLeftLabel(r.daysLeft ?? 0);
    case 'pending':
      return r.iChallenged ? 'Awaiting answer' : 'Waiting for you';
    case 'declined':
      return 'Declined';
    case 'cancelled':
      return 'Withdrawn';
  }
}

export function rivalryStatusColor(r: RivalryView): string {
  if (r.status === 'completed') return r.outcome === 'won' ? colors.gold : r.outcome === 'lost' ? colors.textMuted : colors.lume;
  if (r.status === 'active') return colors.lume;
  return colors.textMuted;
}

/** "You lead by 3 days", "Kael leads by 2.5%", "All square". Null before the rivalry has a score. */
export function leadLine(r: RivalryView): string | null {
  if (r.status !== 'active' && r.status !== 'completed') return null;
  if (r.status === 'active' && r.notStarted) return null;
  const gap = round1(Math.abs(r.myScore - r.rivalScore));
  const name = r.rival?.name ?? 'Your rival';
  const done = r.status === 'completed';
  if (gap === 0) return done ? 'Finished level' : 'All square';
  const by = formatRivalryScore(r, gap);
  if (r.myScore > r.rivalScore) return done ? `You finished ahead by ${by}` : `You lead by ${by}`;
  return done ? `${name} finished ahead by ${by}` : `${name} leads by ${by}`;
}

/**
 * Tug-of-war bar: your share of the combined score in gold from the left,
 * your rival's in violet from the right. Level (including 0–0) sits at the
 * middle; a negative score counts as nothing.
 */
export function TugBar({ me, rival, height = 10 }: { me: number; rival: number; height?: number }) {
  const a = Math.max(0, me);
  const b = Math.max(0, rival);
  const share = a + b === 0 ? 0.5 : a / (a + b);
  const pct = Math.round(share * 1000) / 10;
  return (
    <View accessible accessibilityLabel={`${pct}%`} style={{ height, borderRadius: height / 2, overflow: 'hidden', flexDirection: 'row', backgroundColor: colors.line }}>
      <View style={{ flex: share, backgroundColor: RIVAL_COLORS.me }} />
      <View style={{ width: 2, backgroundColor: colors.surface }} />
      <View style={{ flex: 1 - share, backgroundColor: RIVAL_COLORS.rival }} />
    </View>
  );
}

const shortDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });

/** Both running scores, day by day: two lines that cross when the lead changes. */
export function RaceChart({ rivalry, daily, rivalName }: { rivalry: Pick<RivalryView, 'unit' | 'durationDays'>; daily: { date: string; me: number; rival: number }[]; rivalName: string }) {
  const { width: screen } = useWindowDimensions();
  const width = Math.min(520, screen - 4 * space.lg);
  const height = 120;
  const pad = 6;
  // The x axis spans the whole rivalry, so a race that has just begun reads as just begun.
  const slots = Math.max(2, rivalry.durationDays);
  const values = daily.flatMap((d) => [d.me, d.rival]);
  const lo = Math.min(0, ...values);
  const hi = Math.max(lo + 1, ...values);
  const x = (i: number) => pad + (i / (slots - 1)) * (width - 2 * pad);
  const y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (height - 2 * pad);
  const path = (key: 'me' | 'rival') => daily.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(d[key]).toFixed(1)}`).join(' ');
  const last = daily.length - 1;
  const first = daily[0];
  const end = daily[last];
  if (!first || !end) return null;
  return (
    <View>
      <Svg width={width} height={height} style={{ alignSelf: 'center' }}>
        <Line x1={pad} x2={width - pad} y1={y(0)} y2={y(0)} stroke={colors.line} strokeWidth={1} />
        <Path d={path('rival')} stroke={RIVAL_COLORS.rival} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        <Path d={path('me')} stroke={RIVAL_COLORS.me} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        <Circle cx={x(last)} cy={y(end.rival)} r={4} fill={RIVAL_COLORS.rival} />
        <Circle cx={x(last)} cy={y(end.me)} r={4} fill={RIVAL_COLORS.me} />
      </Svg>
      <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
        <T variant="tiny">{shortDay(first.date)}</T>
        <Row gap={space.md}>
          <Legend color={RIVAL_COLORS.me} label="You" />
          <Legend color={RIVAL_COLORS.rival} label={rivalName} />
        </Row>
        <T variant="tiny">{`Day ${daily.length} of ${rivalry.durationDays}`}</T>
      </Row>
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <Row gap={space.xs}>
      <View style={{ width: 10, height: 3, borderRadius: 2, backgroundColor: color }} />
      <T variant="tiny" numberOfLines={1} style={{ maxWidth: 96 }}>{label}</T>
    </Row>
  );
}
