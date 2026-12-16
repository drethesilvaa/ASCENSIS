import { isPitchSport, setGround , formatSetScores, getActivityType, getExercise, sourceAppName } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { Fragment } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMe, usePlayerActivity } from '@/api/hooks';
import type { PublicExercise } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { BjjPostBlock } from '@/components/game/Bjj';
import { EventPhoto } from '@/components/game/EventPhoto';
import { postTitle } from '@/components/game/ActivityPost';
import { distanceStats, exerciseTotal, tileLabel } from '@/components/share/logic';
import { useWodSummary } from '@/components/game/WodFields';
import { KudosBar } from '@/components/game/Kudos';
import { ContentMenu } from '@/components/game/ReportContent';
import { HeatmapView } from '@/components/game/HeatmapCard';
import { RoutePreview } from '@/components/game/RouteMap';
import { SaveRouteButton } from '@/components/game/SaveRouteButton';
import { HEADER_HEIGHT, MetricGrid, sessionKicker, sessionMetrics, SessionCard, SessionPage, SessionSection, SplitsCard } from '@/components/session/SessionKit';
import { EmptyState, Icon, Loading, Row, Screen, T } from '@/components/ui';
import { formatClock, formatDate, formatNumber, formatTime, relativeTime, sourceLabel } from '@/lib/format';
import { dateLocale, tr, trMaybe , t } from '@/lib/i18n';
import { formatDistance, formatWeight, useUnits, weightIn, type WeightUnit } from '@/lib/units';
import { colors, space } from '@/theme';
import { ExportButton } from '@/components/billing/ExportButton';

/** Sports done to cover ground, where an average pace or speed means something. */
const DISTANCE_TYPES = ['running', 'walking', 'cycling', 'swimming', 'rowing', 'wheelchair_racing', 'handcycling', 'para_swimming'];

/**
 * A friend's session in full (or your own, as friends see it), in the session look: the
 * numbers, the route when they share it, and every exercise. Heart rate, effort and notes
 * never come here. Opened from the feed and from a profile. Route: /sessions/<id>?userId=<owner>.
 */
export default function FriendSession() {
  const { id, userId } = useLocalSearchParams<{ id: string; userId: string }>();
  const query = usePlayerActivity(userId, id);
  const me = useMe();
  const units = useUnits();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wodSummary = useWodSummary();
  const s = query.data;

  if (!s) {
    return (
      <Screen title={tr('Session')} back>
        {query.isLoading ? <Loading /> : <EmptyState icon="run" title={tr('This session is not available')} body={me.data?.id === userId ? tr('Friends can’t see this session. Check “What friends see” in Settings, Privacy.') : tr('It may have been deleted, or the athlete no longer shares their sessions.')} />}
      </Screen>
    );
  }

  const a = s.activity;
  const isMe = !!me.data && me.data.id === s.player.userId;
  const sport = trMaybe(getActivityType(a.typeKey)?.name ?? a.typeKey);
  const title = postTitle(a);
  const recordedWith = a.source && a.source !== 'manual' ? sourceAppName(a.sourceApp) ?? sourceLabel[a.source] : null;
  const st = a.stats;
  // Only distance sports get a rate and distance summary; sport sessions keep their own metrics.
  const distanceSport = DISTANCE_TYPES.includes(a.typeKey);
  const grid = st ? [
    ...(!distanceSport && st.distanceKm ? [{ key: 'distance', label: tr('DISTANCE'), value: formatDistance(st.distanceKm, units.distance, 2) }] : []),
    ...sessionMetrics(
      { typeKey: a.typeKey, durationSec: a.durationSec ?? null, distanceKm: st.distanceKm, elevationGainM: st.elevationGainM, rounds: a.bjj ? null : st.rounds, steps: st.steps, avgPowerW: st.avgPowerW, setCount: st.sets, volumeKg: st.volumeKg },
      units,
      { distanceSport },
    ),
  // Distance and pace lead in the summary card below, so the tiles leave them out.
  ].filter((item) => !(a.wod && item.key === 'sets')).filter((item) => !distanceSport || (item.key !== 'distance' && item.key !== 'rate')) : [];
  const exercises = a.exercises ?? [];
  const firstName = s.player.name.split(' ')[0] ?? s.player.name;
  const runDistance = st?.distanceKm ?? null;
  const summary = distanceSport ? [
    ...distanceStats(a.typeKey, runDistance, a.durationSec, units, dateLocale()).slice(0, 2),
    ...(a.durationSec ? [{ label: 'Time', value: formatClock(a.durationSec) }] : []),
  ] : [];
  const match = a.match?.result ? a.match : null;
  // Without a distance, only an imported session has something to explain; a manual one (or one shared as a summary) gets the ring.
  const showSummary = distanceSport && (!!runDistance || (!!a.source && a.source !== 'manual'));

  return (
    <SessionPage
      header={{
        typeKey: a.typeKey,
        title,
        verbatimTitle: true,
        kicker: sessionKicker([title !== sport ? sport : null, formatDate(a.startedAt), formatTime(a.startedAt), recordedWith]),
        pill: { label: (isMe ? tr('You') : firstName).toUpperCase(), tone: colors.lume },
        leading: 'back',
        // The session's own photo, when there is one, takes the place of the sport's art.
        background: s.photo ? <EventPhoto photoId={s.photo.photoId} width={width} height={HEADER_HEIGHT + insets.top} label={`Photo from ${title}`} square /> : undefined,
      }}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
      footer={isMe ? undefined : <KudosBar activityId={s.id} reactions={s.reactions} canReact />}>
      <Row style={{ paddingHorizontal: space.sm }}>
        <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Open ${s.player.name}`)} onPress={() => router.push(`/players/${s.player.userId}`)} style={{ flex: 1 }}>
          <Row>
            <Avatar photoUrl={s.player.photoUrl} size={36} label={`${s.player.name}'s profile photo`} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong" numberOfLines={1}>{s.player.name}</T>
              <T variant="tiny">{relativeTime(a.startedAt)}</T>
            </View>
            <Icon name="chevronRight" size={18} color={colors.textFaint} />
          </Row>
        </Pressable>
        {/* Report this session or its photo, or block its author. Hidden on your own. */}
        {!isMe ? <ContentMenu target={{ userId: s.player.userId, name: s.player.name, activityId: s.id, photoId: s.photo?.photoId }} onBlocked={() => router.back()} /> : null}
      </Row>

      {/* The score first, then the time and the rest: what happened before how long it took. */}
      {a.wod ? (
        <SessionSection label="WOD">
          <SessionCard><T variant="display" style={styles.runNumber}>{wodSummary(a.wod, st?.rounds)}</T></SessionCard>
        </SessionSection>
      ) : null}
      {match || st?.grade || (a.durationSec && !showSummary) ? (
        <SessionCard style={styles.result}>
          <Row align="flex-start" gap={space.lg}>
            {match ? (
              <View style={{ flex: 1 }}>
                <T variant="label" color={colors.textMuted}>{tr('RESULT')}</T>
                <T variant="display" style={styles.runNumber}>{tr(match.result === 'win' ? 'Win' : match.result === 'draw' ? 'Draw' : 'Loss')}{match.scoreFor != null && match.scoreAgainst != null ? ` ${match.scoreFor}–${match.scoreAgainst}` : ''}</T>
                {match.sets?.length ? <T variant="small" color={colors.textMuted} style={{ fontVariant: ['tabular-nums'] }}>{formatSetScores(match.sets)}</T> : null}
              </View>
            ) : null}
            {st?.grade ? (
              <View style={{ flex: 1 }}>
                <T variant="label" color={colors.textMuted}>{tr('HARDEST GRADE')}</T>
                <T variant="display" style={styles.runNumber} verbatim>{st.grade}</T>
              </View>
            ) : null}
            {a.durationSec && !showSummary ? (
              <View style={{ flex: 1 }}>
                <T variant="label" color={colors.textMuted}>{tr('DURATION')}</T>
                <T variant="display" style={styles.runNumber}>{formatClock(a.durationSec)}</T>
              </View>
            ) : null}
          </Row>
        </SessionCard>
      ) : null}
      {showSummary ? (
        <SessionCard style={styles.runSummary}>
          <T variant="label" color={colors.lume}>{tr('ACTIVITY SUMMARY')}</T>
          <Row style={styles.runSummaryValues}>
            {summary.map((item, index) => <Fragment key={item.label}>
              {index > 0 ? <View style={styles.runSummaryDivider} /> : null}
              <View style={styles.runSummaryValue}>
              <T variant="label" color={colors.textMuted} numberOfLines={1} style={styles.runLabel}>{tr(tileLabel(item.label))}</T>
              <T variant="display" numberOfLines={1} adjustsFontSizeToFit style={styles.runNumber}>{item.value.split(' ')[0]}</T>
              {item.value.includes(' ') ? <T variant="tiny" color={colors.textMuted} numberOfLines={1}>{item.value.slice(item.value.indexOf(' ') + 1)}</T> : null}
              </View>
            </Fragment>)}
          </Row>
          {!runDistance ? <T variant="tiny" color={colors.warning}>{tr('Distance was not supplied by the recording app.')}</T> : null}
        </SessionCard>
      ) : null}
      {grid.length ? <MetricGrid items={grid} /> : null}
      {a.bjj ? <SessionCard><BjjPostBlock bjj={a.bjj} /></SessionCard> : null}

      {s.route ? (
        <SessionSection label={tr('Route')}>
          <RoutePreview route={s.route} title={title} height={200} sport={a.typeKey} heatmap={s.heatmap} pitchFormat={st?.pitchFormat} />
          {isMe ? <ExportButton path={`/activities/${s.id}/route.gpx`} label={t('pro.export.gpx')} style={{ marginTop: space.sm }} /> : null}
          {!isMe ? <SaveRouteButton activityId={s.id} typeKey={a.typeKey} startedAt={a.startedAt} ownerName={s.player.name} style={{ marginTop: space.sm }} /> : null}
        </SessionSection>
      ) : null}

      {s.splits?.length ? <SplitsCard splitsSecPerKm={s.splits} units={units} /> : null}

      {s.heatmap && isPitchSport(a.typeKey) ? (
        <SessionSection label={tr('HEAT MAP')}>
          <HeatmapView heatmap={s.heatmap} sport={a.typeKey} format={st?.pitchFormat} />
        </SessionSection>
      ) : null}

      {exercises.length ? (
        <SessionSection
          label={tr('The workout')}
          right={<T variant="tiny" color={colors.textFaint} style={{ fontVariant: ['tabular-nums'] }}>{tr('{exercises} exercises · {sets} sets', { exercises: exercises.length, sets: exercises.reduce((n, e) => n + e.sets.length, 0) })}</T>}>
          <SessionCard style={styles.ledger}>
            {exercises.map((e, i) => <ExerciseRow key={`${e.exerciseKey}-${i}`} exercise={e} last={i === exercises.length - 1} weightUnit={units.weight} />)}
          </SessionCard>
        </SessionSection>
      ) : null}

      {s.photo?.caption ? <T variant="body" style={{ paddingHorizontal: space.sm }}>{s.photo.caption}</T> : null}

      <T variant="tiny" color={colors.textMuted} center>
        {isMe ? tr('This is what your friends see. Heart rate, effort and notes stay private.') : tr('Heart rate, effort and notes are never shared.')}
      </T>
    </SessionPage>
  );
}

type PublicSet = PublicExercise['sets'][number];

/** A weight in the athlete's unit, as a bare number ("100") or with its unit ("100 kg"). */
const load = (kg: number, u: WeightUnit, withUnit = false) => (withUnit ? formatWeight(kg, u) : formatNumber(weightIn(kg, u)));

/** One set as text: "70" (reps), "45s" (a hold), "12 × 60" (reps × load; the unit only on the best set). */
const setText = (set: PublicSet, u: WeightUnit, best = false) =>
  set.holdSec ? `${set.holdSec}s` : set.distanceM || set.calories ? `${set.weightKg ? `${load(set.weightKg, u, true)} · ` : ''}${setGround(set)}` : set.weightKg ? `${set.reps} × ${load(set.weightKg, u, best)}` : String(set.reps);

/**
 * One exercise as a ledger row: the name and its total on one line (reps, volume, or hold
 * time), the sets under it on one line. Identical sets fold into "3 × 15"; the heaviest set
 * of a loaded exercise is in gold and carries the unit.
 */
function ExerciseRow({ exercise, last, weightUnit: u }: { exercise: PublicExercise; last: boolean; weightUnit: WeightUnit }) {
  const sets = exercise.sets;
  const loaded = sets.filter((set) => set.weightKg > 0 && !set.distanceM && !set.calories);
  const top = loaded.reduce<PublicSet | null>((best, set) => (!best || set.weightKg > best.weightKg || (set.weightKg === best.weightKg && set.reps > best.reps) ? set : best), null);
  const sum = exerciseTotal(sets);
  const total = {
    value: formatNumber(sum.kind === 'volume' ? Math.round(weightIn(sum.value, u)) : sum.value),
    unit: sum.kind === 'volume' ? u : sum.kind === 'metres' ? 'm' : sum.kind === 'calories' ? 'cal' : sum.kind === 'seconds' ? 's' : tr('reps'),
  };
  const texts = sets.map((set) => setText(set, u));
  const same = sets.length > 1 && texts.every((t) => t === texts[0]);
  const name = trMaybe(getExercise(exercise.exerciseKey)?.name ?? exercise.exerciseKey);
  return (
    <View style={[styles.row, !last && styles.rowLine]} accessible accessibilityLabel={`${name}: ${total.value} ${total.unit}. ${sets.map((set) => setText(set, u, set === top)).join(', ')}`}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <T variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{name}</T>
        <T variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>{total.value}<T variant="tiny" color={colors.textFaint}>{` ${total.unit}`}</T></T>
      </Row>
      {/* One unweighted set says nothing the total has not: "5" under "5 reps". */}
      {sets.length === 1 && !sets[0]!.weightKg ? null : <T variant="small" color={colors.textMuted} style={{ marginTop: 2, fontVariant: ['tabular-nums'] }}>
        {same
          ? (top ? tr('{count} sets · {set}', { count: sets.length, set: setText(top, u, true) }) : `${sets.length} × ${texts[0]}`)
          : sets.map((set, i) => (
            <T key={i} variant="small" color={set === top ? colors.gold : colors.textMuted} style={set === top ? { fontWeight: '600' } : undefined}>
              {i > 0 ? <T variant="small" color={colors.lineStrong}>{'  ·  '}</T> : null}
              {setText(set, u, set === top)}
            </T>
          ))}
      </T>}
    </View>
  );
}

const styles = StyleSheet.create({
  result: { marginHorizontal: space.sm },
  runSummary: { marginHorizontal: space.sm, backgroundColor: colors.goldSoft, borderColor: colors.gold, borderWidth: StyleSheet.hairlineWidth },
  runSummaryValues: { marginTop: space.md, alignItems: 'stretch' },
  runSummaryValue: { flex: 1 },
  // Tighter than the usual label: "VELOCIDADE" has to fit a third of a narrow phone.
  runLabel: { fontSize: 10, letterSpacing: 0.4 },
  runSummaryDivider: { width: StyleSheet.hairlineWidth, backgroundColor: colors.gold, marginHorizontal: space.sm },
  // Three columns on a narrow phone: the display size would cut "5.00 km" short.
  runNumber: { marginTop: space.xs, fontSize: 20, lineHeight: 26, fontVariant: ['tabular-nums'] },
  ledger: { paddingVertical: space.xxs },
  row: { paddingVertical: space.md },
  rowLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
});
