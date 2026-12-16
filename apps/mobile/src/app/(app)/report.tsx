import { router, useLocalSearchParams } from 'expo-router';
import { shareText } from '@/lib/share';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useInvite, useReport } from '@/api/hooks';
import type { PeriodTotals, Report } from '@/api/types';
import { Stat } from '@/components/game';
import { Async, Button, Card, Icon, Pill, Row, Screen, Section, T } from '@/components/ui';
import { formatAssessmentValue, formatDuration } from '@/lib/format';
import { useUnits } from '@/lib/units';
import { colors, space } from '@/theme';
import { trMaybe, dateLocale } from '@/lib/i18n';
import { ProHistoryNotice, useHistoryFloor } from '@/components/billing/ProPaywall';

const minutes = (m: number) => (m <= 0 ? '0 min' : formatDuration(m * 60));

function label(period: string): string {
  if (period.length === 4) return period;
  return new Date(`${period}-15T12:00:00`).toLocaleDateString(dateLocale(), { month: 'long', year: 'numeric' });
}

function step(period: string, by: number): string {
  if (period.length === 4) return String(Number(period) + by);
  const [y, m] = period.split('-').map(Number) as [number, number];
  const n = y * 12 + (m - 1) + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
}

/** "+3 vs October" / "Same as October", compared with the period before. */
function change(now: number, before: number, unit: (n: number) => string, prev: string): string {
  const d = now - before;
  if (d === 0) return `Same as ${prev}`;
  return `${d > 0 ? '+' : '−'}${unit(Math.abs(d))} vs ${prev}`;
}

/** A month or a year in review: totals, highlights, the comparison, and a way to share it. */
export default function ReportScreen() {
  const params = useLocalSearchParams<{ period?: string }>();
  const [period, setPeriod] = useState<string | undefined>(params.period);
  const report = useReport(period);
  // Free accounts: monthly reviews that reach into the last 60 days. Years and older months are Pro.
  const floor = useHistoryFloor();
  const monthEnd = (p: string) => { const [y, m] = p.split('-').map(Number) as [number, number]; return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
  const canOpen = (p: string) => !floor || (p.length === 7 && monthEnd(p) >= floor);
  const invite = useInvite();
  const units = useUnits();

  const share = (r: Report) => {
    const lines = [
      `My ${label(r.period)}${r.complete ? '' : ' so far'} on Ascensis:`,
      `${r.sessions} sessions · ${minutes(r.minutes)} · ${r.activeDays} active days`,
      r.topDiscipline ? `Most trained: ${r.topDiscipline.name} (${minutes(r.topDiscipline.minutes)})` : null,
      r.records.count > 0 ? `${r.records.count} personal record${r.records.count === 1 ? '' : 's'}` : null,
      r.ranksEarned.length > 0 ? `New rank: ${r.ranksEarned.at(-1)!.name}` : null,
      invite.data ? `\nTrain with me: ${invite.data.url}` : null,
    ].filter(Boolean);
    void shareText('review', lines.join('\n'));
  };

  return (
    <Screen title="Review" back refreshing={report.isRefetching} onRefresh={() => void report.refetch()}>
      <ProHistoryNotice />
      <Async query={report}>
        {(r) => {
          const prevLabel = r.kind === 'year' ? r.previous.period : new Date(`${r.previous.period}-15T12:00:00`).toLocaleDateString(dateLocale(), { month: 'long' });
          // The period in progress is the latest one there is.
          const isFuture = !r.complete;
          return (
            <>
              <Row style={{ justifyContent: 'space-between' }}>
                {canOpen(step(r.period, -1)) ? <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Previous period')} hitSlop={12} onPress={() => setPeriod(step(r.period, -1))}><Icon name="chevronLeft" color={colors.textMuted} /></Pressable> : <View style={{ width: 24 }} />}
                <View style={{ alignItems: 'center' }}>
                  <T variant="title">{label(r.period)}</T>
                  <T variant="small">{r.complete ? (r.kind === 'year' ? 'Year in review' : 'Month in review') : 'So far'}</T>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={trMaybe('Next period')} hitSlop={12} disabled={isFuture} onPress={() => setPeriod(step(r.period, 1))}><Icon name="chevronRight" color={isFuture ? colors.line : colors.textMuted} /></Pressable>
              </Row>
              <Row gap={space.sm} style={{ justifyContent: 'center', marginTop: space.md }}>
                <Button label="Month" small variant={r.kind === 'month' ? 'primary' : 'secondary'} onPress={() => setPeriod(r.kind === 'month' ? r.period : `${r.period}-${r.to.slice(5, 7)}`)} />
                {floor ? null : <Button label="Year" small variant={r.kind === 'year' ? 'primary' : 'secondary'} onPress={() => setPeriod(r.period.slice(0, 4))} />}
              </Row>

              {r.sessions === 0 ? (
                <Card style={{ marginTop: space.lg }}>
                  <T variant="heading" center>A quiet {r.kind}</T>
                  <T variant="small" center style={{ marginTop: space.xs }}>Rest is part of training. Your history is all still here.</T>
                </Card>
              ) : (
                <>
                  <Card style={{ marginTop: space.lg }} accent={colors.gold}>
                    <Row>
                      <Stat label="Sessions" value={r.sessions} />
                      <Stat label="Time" value={minutes(r.minutes)} />
                      <Stat label="Active days" value={r.activeDays} />
                    </Row>
                    <Row style={{ marginTop: space.md }}>
                      <Stat label="XP" value={r.xp} color={colors.gold} />
                      <Stat label="Records" value={r.records.count} />
                      <Stat label="Puzzles" value={r.puzzles} />
                    </Row>
                    <Compare now={r} before={r.previous} prev={prevLabel} />
                  </Card>

                  {r.months ? <MonthBars months={r.months} /> : null}

                  <Section title="Highlights">
                    <Card style={{ gap: space.md }}>
                      {r.topDiscipline ? <Highlight icon="sparkle" title={`Most trained: ${r.topDiscipline.name}`} detail={minutes(r.topDiscipline.minutes)} /> : null}
                      {r.longestMinutes > 0 ? <Highlight icon="clock" title="Longest session" detail={minutes(r.longestMinutes)} /> : null}
                      {r.ranksEarned.map((k) => <Highlight key={k.key} icon="crest" title={`Rank earned: ${k.name}`} />)}
                      {r.records.top.map((rec) => <Highlight key={`${rec.label}${rec.localDate}`} icon="bolt" title={`Record: ${rec.label}`} detail={formatAssessmentValue(rec.value, rec.unit, units)} />)}
                      {r.achievements.length > 0 ? (
                        <View>
                          <Row gap={space.sm}><Icon name="trophy" size={18} color={colors.gold} /><T variant="bodyStrong">{r.achievements.length} trophies earned</T></Row>
                          <Row gap={space.xs} style={{ flexWrap: 'wrap', marginTop: space.xs, marginLeft: 18 + space.sm }}>
                            {r.achievements.slice(0, 8).map((a) => <Pill key={a.key} label={a.title} color={colors.gold} />)}
                          </Row>
                        </View>
                      ) : null}
                    </Card>
                  </Section>

                  <Button label="Share" icon="link" onPress={() => share(r)} style={{ marginTop: space.lg }} />
                </>
              )}
              <Button label="Back to profile" variant="ghost" onPress={() => router.back()} style={{ marginTop: space.sm }} />
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

function Compare({ now, before, prev }: { now: PeriodTotals; before: PeriodTotals; prev: string }) {
  if (before.sessions === 0) return null;
  return (
    <View style={{ marginTop: space.md, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: space.sm, gap: 2 }}>
      <T variant="tiny">{change(now.sessions, before.sessions, (n) => `${n} session${n === 1 ? '' : 's'}`, prev)}</T>
      <T variant="tiny">{change(now.minutes, before.minutes, minutes, prev)}</T>
    </View>
  );
}

function Highlight({ icon, title, detail }: { icon: 'sparkle' | 'clock' | 'crest' | 'bolt'; title: string; detail?: string }) {
  return (
    <Row gap={space.sm}>
      <Icon name={icon} size={18} color={colors.gold} />
      <T variant="bodyStrong" style={{ flex: 1 }}>{title}</T>
      {detail ? <T variant="small">{detail}</T> : null}
    </Row>
  );
}

/** Sessions per month, one series: no legend, the title names it. Tap a month for its numbers. */
function MonthBars({ months }: { months: NonNullable<Report['months']> }) {
  const [picked, setPicked] = useState<number | null>(null);
  // Measured, not guessed from the screen width: the card's padding made the guess too wide and clipped Oct–Dec.
  const [measured, setMeasured] = useState(0);
  const width = Math.min(520, measured);
  const height = 100;
  const slot = width / 12;
  const bar = slot - 6;
  const max = Math.max(1, ...months.map((m) => m.sessions));
  const shown = picked === null ? null : months[picked]!;
  return (
    <Card style={{ marginTop: space.md }} label="Sessions per month">
      <T variant="label">Sessions per month</T>
      <T variant="small" style={{ marginVertical: space.xs }}>
        {shown ? `${new Date(`${shown.month}-15T12:00:00`).toLocaleDateString(dateLocale(), { month: 'long' })}: ${shown.sessions} sessions · ${minutes(shown.minutes)}` : 'Tap a month for details'}
      </T>
      <View onLayout={(e) => setMeasured(Math.floor(e.nativeEvent.layout.width))} style={{ alignSelf: 'stretch' }} />
      {width > 0 ? (<>
      <View style={{ width, height, alignSelf: 'center' }}>
        <Svg width={width} height={height}>
          <Rect x={0} y={height - 1} width={width} height={1} fill={colors.line} />
          {months.map((m, i) => {
            const h = (m.sessions / max) * (height - 6);
            if (h <= 0) return null;
            const x = i * slot + 3;
            const y = height - 1 - h;
            const r = Math.min(4, bar / 2, h);
            return <Path key={m.month} d={`M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + bar - r},${y} Q${x + bar},${y} ${x + bar},${y + r} L${x + bar},${y + h} Z`} fill={colors.gold} opacity={picked === null || picked === i ? 1 : 0.45} />;
          })}
        </Svg>
        <View style={{ position: 'absolute', inset: 0, flexDirection: 'row' }}>
          {months.map((m, i) => (
            <Pressable key={m.month} style={{ width: slot, height }} onPress={() => setPicked(picked === i ? null : i)} accessibilityRole="button"
              accessibilityLabel={`${new Date(`${m.month}-15T12:00:00`).toLocaleDateString(dateLocale(), { month: 'long' })}: ${m.sessions} sessions`} />
          ))}
        </View>
      </View>
      <Row gap={0} style={{ width, alignSelf: 'center', marginTop: 4 }}>
        {['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'].map((l, i) => <T key={i} variant="tiny" style={{ width: slot, textAlign: 'center' }}>{l}</T>)}
      </Row>
      </>) : null}
    </Card>
  );
}
