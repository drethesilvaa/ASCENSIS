import { setGround } from '@ascensis/engine';
import { getActivityType, getExercise, kgTo, METRIC_UNITS, sourceAppName } from '@ascensis/engine';
import { distanceStats, tileLabel } from '@/components/share/logic';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { ActivityPhoto, PlayerCard, PublicExercise, ReactionSummary } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { Card, Icon, Row, T } from '@/components/ui';
import { formatDate, formatDuration, formatNumber, formatTime, relativeTime, sourceLabel } from '@/lib/format';
import { colors, radius, space } from '@/theme';
import { EventPhoto } from './EventPhoto';
import { KudosBar } from './Kudos';
import { RouteOutline, RoutePreview } from './RouteMap';
import { SaveRouteButton } from './SaveRouteButton';
import { BjjPostBlock } from './Bjj';
import { useWodSummary } from './WodFields';
import { ContentMenu } from './ReportContent';
import { dateLocale, tr, trMaybe } from '@/lib/i18n';
import { formatElevation, formatWeight, useUnits, type UnitPrefs, type WeightUnit } from '@/lib/units';

/** One shared session, as a profile or the friends feed shows it. */
export interface PostItem {
  id: string;
  activity: ActivityPhoto['activity'];
  photo: Omit<ActivityPhoto, 'activity'> | null;
  reactions?: ReactionSummary;
  /** Trimmed GPS route, when the athlete shares routes. */
  route?: string | null;
}

/**
 * A shared session's title: its own label (a WOD's name), else the sport. A day of steps
 * synced from a health app reads "Total steps"; where it came from shows beside the time.
 */
export function postTitle(a: ActivityPhoto['activity']): string {
  if (a.typeKey === 'steps') return tr('Total steps');
  // A label is what the athlete (or their app) called it: never translated. Show it with `verbatim`.
  return a.stats?.label ? a.stats.label : trMaybe(getActivityType(a.typeKey)?.name ?? a.typeKey);
}

/** Never shown to anyone else: these describe the athlete's body, not the session. */
export const PRIVATE_STATS = new Set(['Avg heart rate', 'Max heart rate', 'Effort']);

/** "1h 20m · 25 sets · 10,604 kg": the shareable numbers on one line, a bare count taking its label. */
export function statsLine(a: ActivityPhoto['activity'], max = 3): string {
  // A match result is the headline and does not use up one of the numbers.
  const lead = a.match?.result ? 1 : 0;
  return photoStats(a)
    .filter((s) => !PRIVATE_STATS.has(s.label) && !(a.bjj && s.label === 'Rounds'))
    .slice(0, max + lead)
    .map((s) => (/^[\d.,]+$/.test(s.value) ? `${s.value} ${trMaybe(s.label).toLowerCase()}` : s.value))
    .join(' · ');
}

/**
 * A shared session as a feed row: who and when, the sport, up to three numbers in the
 * session grid's style, the heaviest set in gold, the exercises by name, the photo or route
 * when there is one, and kudos. Tapping it opens the session's page.
 * The same card shows in the friends feed, on a profile and in a guild.
 */
export function ActivityPost({ item, player, canReact, onPress, largePhoto = false }: {
  item: PostItem;
  /** The athlete, shown as a header (the feed). Omit on their own profile. */
  player?: PlayerCard;
  canReact: boolean;
  /** Replaces the default tap, which opens the shared session page (needs `player`). */
  onPress?: () => void;
  largePhoto?: boolean;
}) {
  const [width, setWidth] = useState(0);
  const units = useUnits();
  const wodSummary = useWodSummary();
  const a = item.activity;
  const title = postTitle(a);
  const numbers = postNumbers(a);
  // One long unit moves them all under, so the row stays level.
  const longUnit = numbers.some((n) => (n.unit?.length ?? 0) > 4);
  const best = bestSet(a.exercises, units.weight);
  const names = exerciseNames(a.exercises);
  const recordedWith = a.source && a.source !== 'manual' ? sourceAppName(a.sourceApp) ?? sourceLabel[a.source] : null;
  const photo = item.photo;
  const when = player ? relativeTime(a.startedAt) : `${formatDate(a.startedAt)} · ${formatTime(a.startedAt)}`;
  const meta = [when, recordedWith].filter(Boolean).join(' · ');
  const open = onPress ?? (player ? () => router.push(`/sessions/${item.id}?userId=${player.userId}`) : undefined);

  return (
    <Card style={{ marginBottom: space.sm }} onPress={open} label={open ? trMaybe(`Open ${title}`) : undefined}>
      {player ? (
        <Row style={{ marginBottom: space.md }}>
          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Open ${player.name}`)} onPress={() => router.push(`/players/${player.userId}`)} style={{ flex: 1 }} hitSlop={4}>
            <Row>
              <Avatar photoUrl={player.photoUrl} size={36} label={`${player.name}'s profile photo`} />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong" numberOfLines={1}>{player.name}</T>
                <T variant="tiny" numberOfLines={1}>{meta}</T>
              </View>
            </Row>
          </Pressable>
          {/* Report this post or photo, or block its author. Hidden on your own posts. */}
          <ContentMenu target={{ userId: player.userId, name: player.name, activityId: item.id, photoId: photo?.photoId }} />
          {open ? <Icon name="chevronRight" size={18} color={colors.textFaint} /> : null}
        </Row>
      ) : null}
      <Row align="flex-start">
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong" numberOfLines={1} style={styles.title} verbatim>{title}</T>
          {!player ? <T variant="tiny" numberOfLines={1}>{meta}</T> : null}
        </View>
        {photo && !largePhoto ? <EventPhoto photoId={photo.photoId} width={56} height={56} label={`Photo from ${title}`} square /> : null}
        {!photo && !largePhoto && item.route ? <RouteOutline route={item.route} width={56} height={56} label={`Route of ${title}`} /> : null}
        {!player && open ? <Icon name="chevronRight" size={18} color={colors.textFaint} /> : null}
      </Row>
      {numbers.length ? (
        <View style={styles.grid}>
          {numbers.map((n, i) => (
            <View key={n.label} style={[styles.cell, i > 0 && styles.cellLine]} accessible accessibilityLabel={`${trMaybe(n.label)}: ${n.value}${n.unit ? ` ${n.unit}` : ''}`}>
              <T variant="label" color={colors.textMuted} numberOfLines={1} style={styles.cellLabel}>{trMaybe(tileLabel(n.label)).toUpperCase()}</T>
              {/* A long unit ("/100 m") goes under its number; beside it, it was cut off. */}
              <T numberOfLines={1} adjustsFontSizeToFit style={styles.cellValue}>
                {n.value}{n.unit && !longUnit ? <T variant="tiny" color={colors.textFaint}>{` ${n.unit}`}</T> : null}
              </T>
              {n.unit && longUnit ? <T variant="tiny" color={colors.textFaint} numberOfLines={1}>{n.unit}</T> : null}
            </View>
          ))}
        </View>
      ) : null}
      {a.wod ? (
        <Row style={{ marginTop: space.md }}>
          <T variant="label" color={colors.gold}>WOD</T>
          <T variant="bodyStrong" style={{ flex: 1, fontVariant: ['tabular-nums'] }}>{wodSummary(a.wod, a.stats?.rounds)}</T>
        </Row>
      ) : null}
      {best ? (
        <View style={styles.best} accessible accessibilityLabel={tr('Best set: {exercise}, {set}', { exercise: best.name, set: best.set })}>
          <T variant="label" color={colors.gold}>{tr('BEST')}</T>
          <T variant="bodyStrong" numberOfLines={1} style={{ flex: 1, fontVariant: ['tabular-nums'] }}>{`${best.name} · ${best.set}`}</T>
        </View>
      ) : null}
      {names ? (
        <T variant="small" color={colors.textMuted} numberOfLines={2} style={{ marginTop: space.sm }}>
          {names.text}{names.more ? <T variant="small" color={colors.textFaint}>{` +${names.more}`}</T> : null}
        </T>
      ) : null}
      {a.bjj ? <BjjPostBlock bjj={a.bjj} /> : null}
      {largePhoto && item.route ? (
        <View style={{ marginTop: space.md }}>
          <RoutePreview route={item.route} title={title} sport={a.typeKey} pitchFormat={a.stats?.pitchFormat} />
          {player ? <SaveRouteButton activityId={item.id} typeKey={a.typeKey} startedAt={a.startedAt} ownerName={player.name} style={{ marginTop: space.sm }} /> : null}
        </View>
      ) : null}
      {photo && largePhoto ? (
        <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ marginTop: space.md, borderRadius: radius.md, overflow: 'hidden' }}>
          {width > 0 ? <EventPhoto photoId={photo.photoId} width={width} label={`Photo from ${title}`} /> : <View style={{ aspectRatio: 4 / 5 }} />}
          {photo.caption ? <T variant="small" style={{ marginTop: space.sm }}>{photo.caption}</T> : null}
        </View>
      ) : null}
      <KudosBar activityId={item.id} reactions={item.reactions} canReact={canReact} />
    </Card>
  );
}

const UNIT = /^(kg|lb|km|mi|m|yd|ft|W|bpm|km\/h|mph|\/km|\/mi|\/100 (m|yd)|\/500 m)$/;

/**
 * Up to three shareable numbers for the card's grid, in the order a runner or lifter scans
 * them (distance, pace, time; or time, sets, volume), each split into value and unit.
 */
export function postNumbers(a: ActivityPhoto['activity']): { label: string; value: string; unit?: string }[] {
  return photoStats(a)
    .filter((s) => !PRIVATE_STATS.has(s.label) && !(a.bjj && s.label === 'Rounds'))
    .slice(0, 3)
    .map((s) => {
      // The first plain space: Portuguese groups digits with a no-break one, and "/100 m" holds its own.
      const at = s.value.indexOf(' ');
      const unit = at > 0 ? s.value.slice(at + 1) : '';
      return UNIT.test(unit) ? { label: s.label, value: s.value.slice(0, at), unit } : { label: s.label, value: s.value };
    });
}

/**
 * The set worth a gold line in the feed. A benchmark lift (squat, bench, deadlift, press)
 * wins when the session has one, so a heavy calf raise or leg press does not outshine it;
 * otherwise the heaviest set. On a tie in weight, the exercise done first keeps it (the main
 * lift usually opens a session), and within one exercise the set with more reps.
 */
export function bestSet(exercises: PublicExercise[] | undefined, u: WeightUnit): { name: string; set: string } | null {
  const pick = (only: (key: string) => boolean) => {
    let top: { key: string; reps: number; weightKg: number } | null = null;
    for (const e of exercises ?? []) {
      if (!only(e.exerciseKey)) continue;
      for (const set of e.sets) {
        // A carry or sled load is not a lift: "1 × 32 kg" would read as a single.
        if (set.weightKg <= 0 || set.distanceM || set.calories) continue;
        const heavier = !top || set.weightKg > top.weightKg;
        const moreReps = !!top && top.key === e.exerciseKey && set.weightKg === top.weightKg && set.reps > top.reps;
        if (heavier || moreReps) top = { key: e.exerciseKey, reps: set.reps, weightKg: set.weightKg };
      }
    }
    return top;
  };
  const best = pick((key) => !!getExercise(key)?.benchmark) ?? pick(() => true);
  return best ? { name: trMaybe(getExercise(best.key)?.name ?? best.key), set: `${best.reps} × ${formatWeight(best.weightKg, u)}` } : null;
}

/** The exercises as one line of names: the first six, and how many more. */
function exerciseNames(exercises: PublicExercise[] | undefined): { text: string; more: number } | null {
  if (!exercises?.length) return null;
  const names = [...new Set(exercises.map((e) => trMaybe(getExercise(e.exerciseKey)?.name ?? e.exerciseKey)))];
  return { text: names.slice(0, 6).join(', '), more: Math.max(0, names.length - 6) };
}

const styles = StyleSheet.create({
  title: { fontSize: 17 },
  grid: { flexDirection: 'row', marginTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  cell: { flex: 1, paddingVertical: space.sm + 2, paddingRight: space.sm },
  cellLine: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.line, paddingLeft: space.md },
  cellLabel: { fontSize: 10, letterSpacing: 0.4 },
  cellValue: { fontSize: 21, fontWeight: '300', color: colors.text, marginTop: 4, fontVariant: ['tabular-nums'] },
  best: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md, paddingHorizontal: space.md, paddingVertical: space.sm + 2, borderRadius: radius.md, backgroundColor: colors.goldSoft, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.gold },
});

/** One set as text: "10 × 40 kg", "15 reps" or "45s". */
function setText(set: PublicExercise['sets'][number], units: UnitPrefs): string {
  if (set.holdSec) return `${set.holdSec}s`;
  if (set.distanceM || set.calories) return `${set.weightKg ? `${set.weightKg} kg · ` : ''}${setGround(set)}`;
  return set.weightKg > 0 ? `${set.reps} × ${formatWeight(set.weightKg, units.weight)}` : `${set.reps} reps`;
}

/** An exercise's sets in one line; identical sets fold into "3 sets · 10 × 40 kg". */
export function exerciseSetsText(sets: PublicExercise['sets'], units: UnitPrefs): string {
  const parts = sets.map((set) => setText(set, units));
  if (parts.length > 1 && parts.every((p) => p === parts[0])) return `${parts.length} sets · ${parts[0]}`;
  return parts.join('  ·  ');
}

/**
 * What was done in a shared session, exercise by exercise: a WOD's movements or
 * the lifts. `limit` keeps feed cards short; the rest is summarised as "+N more".
 */
export function ExerciseList({ exercises, limit, style }: { exercises: PublicExercise[]; limit?: number; style?: object }) {
  const units = useUnits();
  const shown = limit ? exercises.slice(0, limit) : exercises;
  const hidden = exercises.length - shown.length;
  return (
    <View style={[{ gap: space.xs }, style]}>
      {shown.map((e) => (
        <View key={e.exerciseKey}>
          <T variant="bodyStrong" numberOfLines={1}>{getExercise(e.exerciseKey)?.name ?? e.exerciseKey}</T>
          <T variant="small">{exerciseSetsText(e.sets, units)}</T>
        </View>
      ))}
      {hidden > 0 ? <T variant="tiny">{trMaybe(`+${hidden} more`)}</T> : null}
    </View>
  );
}

/** Headline numbers for the event behind a photo, in the order a runner or lifter scans them. */

export function photoStats(a: ActivityPhoto['activity'], units: UnitPrefs = METRIC_UNITS): { label: string; value: string }[] {
  const st = a.stats;
  if (!st) return [];
  const out: { label: string; value: string }[] = [];
  const duration = a.durationSec ?? 0;
  // A ski day is told by its vertical, so that comes first.
  const ski = a.typeKey === 'skiing';
  if (ski && st.elevationGainM) out.push({ label: 'Total vertical', value: formatElevation(st.elevationGainM, units.distance) });
  out.push(...distanceStats(a.typeKey, st.distanceKm, duration, units, dateLocale()));
  if (duration) out.push({ label: 'Time', value: formatDuration(duration) });
  if (!ski && st.elevationGainM) out.push({ label: 'Elevation', value: formatElevation(st.elevationGainM, units.distance) });
  if (st.avgHeartRate) out.push({ label: 'Avg heart rate', value: `${Math.round(st.avgHeartRate)} bpm` });
  if (st.maxHeartRate) out.push({ label: 'Max heart rate', value: `${Math.round(st.maxHeartRate)} bpm` });
  if (st.avgPowerW) out.push({ label: 'Avg power', value: `${Math.round(st.avgPowerW)} W` });
  if (st.sets) out.push({ label: 'Sets', value: String(st.sets) });
  if (st.volumeKg) out.push({ label: 'Volume', value: `${formatNumber(Math.round(kgTo(st.volumeKg, units.weight)))} ${units.weight}` });
  if (st.rounds) out.push({ label: 'Rounds', value: String(st.rounds) });
  if (st.steps) out.push({ label: 'Steps', value: formatNumber(Math.round(st.steps)) });
  if (st.rpe) out.push({ label: 'Effort', value: `${st.rpe}/10` });
  if (a.match?.result) out.unshift({ label: 'Result', value: `${tr(a.match.result === 'win' ? 'Win' : a.match.result === 'draw' ? 'Draw' : 'Loss')}${a.match.scoreFor != null && a.match.scoreAgainst != null ? ` ${a.match.scoreFor}–${a.match.scoreAgainst}` : ''}` });
  return out;
}

