import { useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { MUSCLE_NAMES, MUSCLES, type Muscle } from '@ascensis/engine';
import type { BodyRegion, CalendarDay, ProgressData } from '@/api/types';
import { BodyFigure, heatLevel, MUSCLE_HEAT } from '@/components/game/BodyFigure';
import { Card, Row, Segmented, T } from '@/components/ui';
import { formatDuration } from '@/lib/format';
import { colors, isDark, space } from '@/theme';
import { trMaybe, dateLocale } from '@/lib/i18n';

/**
 * Categorical slots for the top three sports, in fixed order (validated for
 * colour-vision deficiency on both surfaces), and a neutral for "Other".
 * Colour follows the sport's rank in this athlete's own top three.
 */
const SERIES = isDark ? ['#3987e5', '#d95926', '#199e70'] : ['#2a78d6', '#eb6834', '#1baf7a'];
const OTHER = colors.lineStrong;
const GAP = 2;

const monthDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short' });
const minutesLabel = (m: number) => (m <= 0 ? '0 min' : formatDuration(m * 60));

type Metric = 'time' | 'xp';

/** Training time per week, stacked by the top three sports, or XP per week. Tap a week for its numbers. */
export function ProgressChart({ data, title }: { data: ProgressData; title: string }) {
  const { width: screen } = useWindowDimensions();
  const [metric, setMetric] = useState<Metric>('time');
  const [picked, setPicked] = useState<number | null>(null);
  const weeks = data.weeks;
  const width = Math.min(520, screen - 2 * space.lg - 2 * space.lg);
  const height = 120;
  const slot = width / weeks.length;
  const bar = Math.max(6, slot - 6);
  const value = (i: number) => (metric === 'time' ? weeks[i]!.minutes : weeks[i]!.xp);
  const max = Math.max(1, ...weeks.map((_, i) => value(i)));
  const topKeys = data.top.map((t) => t.key);
  const selected = picked ?? weeks.length - 1;
  const w = weeks[selected]!;
  const total = metric === 'time' ? weeks.reduce((s, x) => s + x.minutes, 0) : weeks.reduce((s, x) => s + x.xp, 0);

  const segments = (i: number) => {
    const wk = weeks[i]!;
    if (metric === 'xp') return [{ color: SERIES[0]!, value: wk.xp }];
    const known = topKeys.map((k, n) => ({ color: SERIES[n]!, value: wk.byDiscipline[k] ?? 0 }));
    const other = wk.minutes - known.reduce((s, k) => s + k.value, 0);
    return [...known, { color: OTHER, value: Math.max(0, other) }].filter((s) => s.value > 0);
  };

  return (
    <Card label={title}>
      <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
        <View>
          <T variant="label">{title}</T>
          <T variant="numberSmall">{metric === 'time' ? minutesLabel(total) : `${total} XP`}</T>
        </View>
        <View style={{ width: 132 }}>
          <Segmented<Metric> value={metric} onChange={(m) => { setMetric(m); }} options={[{ value: 'time', label: 'Time' }, { value: 'xp', label: 'XP' }]} />
        </View>
      </Row>

      <T variant="small" style={{ marginBottom: space.xs }} accessibilityLiveRegion="polite">
        {picked === null ? 'This week' : `Week of ${monthDay(w.weekStart)}`}: {metric === 'time' ? `${minutesLabel(w.minutes)} · ${w.sessions} session${w.sessions === 1 ? '' : 's'}` : `${w.xp} XP`}
      </T>

      <View style={{ width, height, alignSelf: 'center' }}>
        <Svg width={width} height={height}>
          <Rect x={0} y={height - 1} width={width} height={1} fill={colors.line} />
          {weeks.map((_, i) => {
            let y = height - 1;
            const x = i * slot + (slot - bar) / 2;
            const segs = segments(i);
            return segs.map((s, n) => {
              const h = Math.max(1, (s.value / max) * (height - 8));
              const top = y - h;
              const last = n === segs.length - 1;
              const rect = last
                // Only the top of the stack is rounded; the base stays square on the axis.
                ? <Path key={`${i}-${n}`} d={roundedTop(x, top, bar, h, Math.min(4, bar / 2, h))} fill={s.color} opacity={picked === null || picked === i ? 1 : 0.45} />
                : <Rect key={`${i}-${n}`} x={x} y={top} width={bar} height={Math.max(0, h - GAP)} fill={s.color} opacity={picked === null || picked === i ? 1 : 0.45} />;
              y = top;
              return rect;
            });
          })}
        </Svg>
        {/* Hit targets: the whole column, wider than the bar. */}
        <View style={[StyleSheet.absoluteFill, { flexDirection: 'row' }]}>
          {weeks.map((wk, i) => (
            <Pressable key={wk.weekStart} style={{ width: slot, height }} onPress={() => setPicked(picked === i ? null : i)}
              accessibilityRole="button" accessibilityLabel={trMaybe(`Week of ${monthDay(wk.weekStart)}: ${minutesLabel(wk.minutes)}, ${wk.sessions} sessions, ${wk.xp} XP`)} />
          ))}
        </View>
      </View>
      <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
        <T variant="tiny">{monthDay(weeks[0]!.weekStart)}</T>
        <T variant="tiny">This week</T>
      </Row>

      {metric === 'time' && data.top.length > 0 ? (
        <View style={{ marginTop: space.md, gap: 6 }}>
          {data.top.map((s, n) => (
            <Row key={s.key} gap={space.sm}>
              <View style={[styles.swatch, { backgroundColor: SERIES[n] }]} />
              <T variant="small" style={{ flex: 1 }}>{s.name}</T>
              <T variant="small" color={colors.text}>{minutesLabel(picked === null ? s.minutes : w.byDiscipline[s.key] ?? 0)}</T>
            </Row>
          ))}
          {weeks.some((wk) => wk.minutes > topKeys.reduce((sum, k) => sum + (wk.byDiscipline[k] ?? 0), 0)) ? (
            <Row gap={space.sm}><View style={[styles.swatch, { backgroundColor: OTHER }]} /><T variant="small" style={{ flex: 1 }}>Other</T></Row>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number): string {
  return `M${x},${y + h} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h} Z`;
}

/** One hue, light to dark: no training, then four steps of time. */
const GOLD_RGB = isDark ? '242,201,127' : '166,122,46';
const HEAT = [colors.surfaceSunken, `rgba(${GOLD_RGB},0.28)`, `rgba(${GOLD_RGB},0.5)`, `rgba(${GOLD_RGB},0.75)`, colors.gold];
const heatStep = (m: number) => (m <= 0 ? 0 : m < 20 ? 1 : m < 45 ? 2 : m < 90 ? 3 : 4);

/** About six months of days, one column per week, Monday at the top. Tap a day for what you did. */
export function TrainingCalendar({ calendar, title }: { calendar: ProgressData['calendar']; title: string }) {
  const { width: screen } = useWindowDimensions();
  const [picked, setPicked] = useState<CalendarDay | { date: string; minutes: 0; sessions: 0 } | null>(null);
  const byDate = new Map(calendar.days.map((d) => [d.date, d]));
  const start = new Date(`${calendar.from}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7)); // back to Monday
  const end = new Date(`${calendar.to}T12:00:00Z`);
  const columns: string[][] = [];
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 7)) {
    columns.push(Array.from({ length: 7 }, (_, i) => new Date(d.getTime() + i * 86_400_000).toISOString().slice(0, 10)));
  }
  const inner = Math.min(520, screen - 4 * space.lg);
  const cell = Math.max(8, Math.floor((inner - (columns.length - 1) * GAP) / columns.length));
  const active = calendar.days.length;

  return (
    <Card label={title}>
      <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
        <T variant="label">{title}</T>
        <T variant="small">{active} active day{active === 1 ? '' : 's'}</T>
      </Row>
      <View style={{ flexDirection: 'row', gap: GAP, alignSelf: 'center' }}>
        {columns.map((week) => (
          <View key={week[0]} style={{ gap: GAP }}>
            {week.map((date) => {
              if (date > calendar.to || date < calendar.from) return <View key={date} style={{ width: cell, height: cell }} />;
              const day = byDate.get(date);
              const isPicked = picked?.date === date;
              return (
                <Pressable key={date} onPress={() => setPicked(isPicked ? null : day ?? { date, minutes: 0, sessions: 0 })} hitSlop={2}
                  accessibilityRole="button" accessibilityLabel={`${monthDay(date)}: ${day ? `${minutesLabel(day.minutes)}, ${day.sessions} sessions` : 'rest day'}`}
                  style={{ width: cell, height: cell, borderRadius: 2, backgroundColor: HEAT[heatStep(day?.minutes ?? 0)], borderWidth: isPicked ? 1.5 : 0, borderColor: colors.text }} />
              );
            })}
          </View>
        ))}
      </View>
      <Row style={{ justifyContent: 'space-between', marginTop: space.sm }}>
        <T variant="tiny" style={{ flex: 1 }}>
          {picked ? `${monthDay(picked.date)}: ${picked.sessions ? `${minutesLabel(picked.minutes)} · ${picked.sessions} session${picked.sessions === 1 ? '' : 's'}` : 'Rest day'}` : 'Rest days count too.'}
        </T>
        <Row gap={3}>
          <T variant="tiny">Less</T>
          {HEAT.map((c) => <View key={c} style={{ width: 9, height: 9, borderRadius: 2, backgroundColor: c }} />)}
          <T variant="tiny">More</T>
        </Row>
      </Row>
    </Card>
  );
}

/** For servers from before the muscle map: spread each region over its muscles. */
const REGION_MUSCLES: Record<BodyRegion, Muscle[]> = { legs: ['quads', 'glutes', 'hamstrings', 'calves'], push: ['chest', 'shoulders', 'triceps'], pull: ['upper_back', 'biceps', 'forearms'], core: ['abs', 'lower_back'] };
const fromRegions = (sets: Record<BodyRegion, number>) => {
  const out = Object.fromEntries(MUSCLES.map((k) => [k, 0])) as Record<Muscle, number>;
  for (const r of Object.keys(REGION_MUSCLES) as BodyRegion[]) for (const k of REGION_MUSCLES[r]) out[k] += sets[r] ?? 0;
  return out;
};
const setsLabel = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)} set${n === 1 ? '' : 's'}`;

/**
 * Working sets per muscle over the last four weeks, on a front and back
 * figure. A muscle an exercise mainly works gets a full set; one that helps
 * gets half. Tap a muscle to see its number.
 */
export function BodyMap({ sets, muscles, days, title }: { sets: Record<BodyRegion, number>; muscles?: Record<Muscle, number>; days: number; title: string }) {
  const [picked, setPicked] = useState<Muscle | null>(null);
  const bySet = muscles ?? fromRegions(sets);
  const max = Math.max(0, ...Object.values(bySet));
  const fill = (k: Muscle) => (picked === k ? colors.text : MUSCLE_HEAT[heatLevel(bySet[k] ?? 0, max)]!);
  const trained = MUSCLES.filter((k) => (bySet[k] ?? 0) > 0).sort((a, b) => bySet[b] - bySet[a]);
  const toggle = (k: Muscle) => setPicked((p) => (p === k ? null : k));
  return (
    <Card label={title}>
      <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
        <T variant="label">{title}</T>
        <T variant="small">Last {days} days</T>
      </Row>
      {trained.length === 0 ? (
        <T variant="small" center>Log a strength session with sets to see which muscles you trained.</T>
      ) : (
        <>
          <Row style={{ justifyContent: 'center', alignItems: 'flex-start' }}>
            <View style={{ alignItems: 'center' }}><BodyFigure side="front" fill={fill} onPressMuscle={toggle} /><T variant="tiny">Front</T></View>
            <View style={{ alignItems: 'center' }}><BodyFigure side="back" fill={fill} onPressMuscle={toggle} /><T variant="tiny">Back</T></View>
          </Row>
          <Row style={{ justifyContent: 'space-between', marginTop: space.sm }}>
            <T variant="tiny" style={{ flex: 1 }}>{picked ? `${MUSCLE_NAMES[picked]}: ${setsLabel(bySet[picked] ?? 0)}` : 'Tap a muscle.'}</T>
            <Row gap={3}>
              <T variant="tiny">Less</T>
              {MUSCLE_HEAT.slice(1).map((c) => <View key={c} style={{ width: 9, height: 9, borderRadius: 2, backgroundColor: c }} />)}
              <T variant="tiny">More</T>
            </Row>
          </Row>
          <View style={styles.muscleList}>
            {trained.map((k) => (
              <Pressable key={k} accessibilityRole="button" onPress={() => toggle(k)} style={styles.muscleItem}>
                <View style={[styles.swatch, { backgroundColor: MUSCLE_HEAT[heatLevel(bySet[k], max)] }]} />
                <T variant="small" color={picked === k ? colors.gold : colors.text} style={{ flex: 1 }}>{MUSCLE_NAMES[k]}</T>
                <T variant="tiny">{setsLabel(bySet[k])}</T>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  swatch: { width: 10, height: 10, borderRadius: 3 },
  muscleList: { flexDirection: 'row', flexWrap: 'wrap', marginTop: space.md, columnGap: space.md },
  muscleItem: { width: '46%', flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 4 },
});
