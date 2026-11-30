import { getActivityType, getExercise, sourceAppName } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMe, usePlayerActivity } from '@/api/hooks';
import type { PublicExercise } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { BjjPostBlock } from '@/components/game/Bjj';
import { EventPhoto } from '@/components/game/EventPhoto';
import { KudosBar } from '@/components/game/Kudos';
import { ContentMenu } from '@/components/game/ReportContent';
import { RoutePreview } from '@/components/game/RouteMap';
import { SaveRouteButton } from '@/components/game/SaveRouteButton';
import { HEADER_HEIGHT, MetricGrid, sessionKicker, sessionMetrics, SessionCard, SessionPage, SessionSection, SummaryRing } from '@/components/session/SessionKit';
import { EmptyState, Icon, Loading, Row, Screen, T } from '@/components/ui';
import { formatClock, formatDate, formatTime, relativeTime, sourceLabel } from '@/lib/format';
import { tr, trMaybe } from '@/lib/i18n';
import { formatDistance, formatWeight, useUnits, type WeightUnit } from '@/lib/units';
import { colors, radius, space } from '@/theme';

/** Sports done to cover ground, where an average pace or speed means something. */
const PACED_TYPES = ['running', 'walking', 'cycling', 'swimming', 'rowing', 'wheelchair_racing', 'handcycling', 'para_swimming'];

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
  const s = query.data;

  if (!s) {
    return (
      <Screen title={tr('Session')} back>
        {query.isLoading ? <Loading /> : <EmptyState icon="run" title={tr('This session is not available')} body={tr('It may have been deleted, or the athlete no longer shares their sessions.')} />}
      </Screen>
    );
  }

  const a = s.activity;
  const isMe = !!me.data && me.data.id === s.player.userId;
  const sport = trMaybe(getActivityType(a.typeKey)?.name ?? a.typeKey);
  const title = a.stats?.label ? trMaybe(a.stats.label) : sport;
  const recordedWith = a.source && a.source !== 'manual' ? sourceAppName(a.sourceApp) ?? sourceLabel[a.source] : null;
  const st = a.stats;
  // Pace or speed only means something for sports done to cover ground; a footballer's or a
  // skier's distance is shown as distance (and climb), not as a running pace.
  const paced = PACED_TYPES.includes(a.typeKey) && !!st?.distanceKm;
  const grid = st ? [
    ...(!paced && st.distanceKm ? [{ key: 'distance', label: tr('DISTANCE'), value: formatDistance(st.distanceKm, units.distance, 2) }] : []),
    ...(!paced && st.elevationGainM ? [{ key: 'elevation', label: tr('CLIMB'), value: String(Math.round(st.elevationGainM)), unit: 'm' }] : []),
    ...sessionMetrics(
      { typeKey: a.typeKey, durationSec: a.durationSec ?? null, distanceKm: st.distanceKm, elevationGainM: st.elevationGainM, rounds: a.bjj ? null : st.rounds, steps: st.steps, avgPowerW: st.avgPowerW, setCount: st.sets, volumeKg: st.volumeKg },
      units,
      { distanceSport: paced },
    ),
  ] : [];
  const exercises = a.exercises ?? [];
  const firstName = s.player.name.split(' ')[0] ?? s.player.name;

  return (
    <SessionPage
      header={{
        typeKey: a.typeKey,
        title,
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

      {a.durationSec ? <SummaryRing label={tr('DURATION')} value={formatClock(a.durationSec)} /> : null}
      {grid.length ? <MetricGrid items={grid} /> : null}
      {a.bjj ? <SessionCard><BjjPostBlock bjj={a.bjj} /></SessionCard> : null}

      {s.route ? (
        <SessionSection label={tr('Route')}>
          <RoutePreview route={s.route} title={title} height={200} />
          {!isMe ? <SaveRouteButton activityId={s.id} typeKey={a.typeKey} startedAt={a.startedAt} ownerName={s.player.name} style={{ marginTop: space.sm }} /> : null}
        </SessionSection>
      ) : null}

      {exercises.length ? (
        <SessionSection label={tr('The workout')}>
          {exercises.map((e, i) => <ExerciseCard key={`${e.exerciseKey}-${i}`} index={i + 1} exercise={e} weightUnit={units.weight} />)}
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

const setText = (set: PublicSet, weightUnit: WeightUnit) =>
  set.holdSec ? `${set.holdSec}s` : set.weightKg ? `${set.reps} × ${formatWeight(set.weightKg, weightUnit)}` : tr('{reps} reps', { reps: set.reps });

/**
 * One exercise as friends see it: its name, the working sets as numbered chips, and a line
 * with the set count, the heaviest set (outlined in gold) and the exercise's volume.
 */
function ExerciseCard({ index, exercise, weightUnit }: { index: number; exercise: PublicExercise; weightUnit: WeightUnit }) {
  const sets = exercise.sets;
  const loaded = sets.filter((set) => set.weightKg > 0);
  const top = loaded.reduce<PublicSet | null>((best, set) => (!best || set.weightKg > best.weightKg || (set.weightKg === best.weightKg && set.reps > best.reps) ? set : best), null);
  const volume = loaded.reduce((sum, set) => sum + set.reps * set.weightKg, 0);
  const reps = sets.reduce((sum, set) => sum + set.reps, 0);
  const summary = [
    tr(sets.length === 1 ? '{count} set' : '{count} sets', { count: sets.length }),
    top ? tr('top {set}', { set: setText(top, weightUnit) }) : reps ? tr('{reps} reps', { reps }) : null,
    volume ? formatWeight(volume, weightUnit, 0) : null,
  ].filter(Boolean).join('  ·  ');
  return (
    <SessionCard style={{ marginBottom: space.sm }}>
      <Row gap={space.sm} style={{ alignItems: 'flex-start' }}>
        <View style={styles.index}><T variant="tiny" color={colors.gold}>{index}</T></View>
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong">{trMaybe(getExercise(exercise.exerciseKey)?.name ?? exercise.exerciseKey)}</T>
          <T variant="tiny" color={colors.textMuted}>{summary}</T>
        </View>
      </Row>
      <View style={styles.sets}>
        {sets.map((set, i) => (
          <View key={i} style={[styles.set, set === top && { borderColor: colors.gold }]} accessible accessibilityLabel={`${tr('Set {n}', { n: i + 1 })}: ${setText(set, weightUnit)}`}>
            <T variant="tiny" color={colors.textMuted}>{i + 1}</T>
            <T variant="small" color={colors.text} style={{ fontVariant: ['tabular-nums'] }}>{setText(set, weightUnit)}</T>
          </View>
        ))}
      </View>
    </SessionCard>
  );
}

const styles = StyleSheet.create({
  index: { width: 24, height: 24, borderRadius: 12, borderWidth: 1, borderColor: colors.gold, alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  sets: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.sm },
  set: { flexDirection: 'row', alignItems: 'baseline', gap: 6, paddingHorizontal: space.sm, paddingVertical: 6, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.surfaceSunken },
});
