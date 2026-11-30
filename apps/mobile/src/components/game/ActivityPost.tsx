import { getActivityType, getExercise, sourceAppName } from '@ascensis/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { ActivityPhoto, PlayerCard, PublicExercise, ReactionSummary } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { activityIcon, Card, Icon, Row, T } from '@/components/ui';
import { formatDate, formatDuration, formatNumber, formatPace, formatTime, relativeTime, sourceLabel } from '@/lib/format';
import { colors, radius, space } from '@/theme';
import { EventPhoto } from './EventPhoto';
import { KudosBar } from './Kudos';
import { RouteOutline, RoutePreview } from './RouteMap';
import { SaveRouteButton } from './SaveRouteButton';
import { BjjPostBlock } from './Bjj';
import { ContentMenu } from './ReportContent';
import { trMaybe } from '@/lib/i18n';
import { formatWeight, useUnits, type UnitPrefs } from '@/lib/units';

/** One shared session, as a profile or the friends feed shows it. */
export interface PostItem {
  id: string;
  activity: ActivityPhoto['activity'];
  photo: Omit<ActivityPhoto, 'activity'> | null;
  reactions?: ReactionSummary;
  /** Trimmed GPS route, when the athlete shares routes. */
  route?: string | null;
}

/** Never shown to anyone else: these describe the athlete's body, not the session. */
const PRIVATE_STATS = new Set(['Avg heart rate', 'Max heart rate', 'Effort']);

/**
 * A session card, Strava-style: what, when, the headline numbers, the photo
 * if there is one, and kudos. In the feed it carries the athlete's name on top
 * and shows the photo large; on a profile it keeps the photo as a thumbnail.
 */
export function ActivityPost({ item, player, canReact, onPress, largePhoto = false }: {
  item: PostItem;
  /** The athlete, shown as a header (the feed). Omit on their own profile. */
  player?: PlayerCard;
  canReact: boolean;
  onPress?: () => void;
  largePhoto?: boolean;
}) {
  const [width, setWidth] = useState(0);
  const a = item.activity;
  const title = a.stats?.label ?? getActivityType(a.typeKey)?.name ?? a.typeKey;
  const stats = photoStats(a).filter((s) => !PRIVATE_STATS.has(s.label) && !(a.bjj && s.label === 'Rounds')).slice(0, 3);
  const recordedWith = a.source && a.source !== 'manual' ? sourceAppName(a.sourceApp) ?? sourceLabel[a.source] : null;
  const photo = item.photo;
  const when = player ? `${relativeTime(a.startedAt)}` : `${formatDate(a.startedAt)} at ${formatTime(a.startedAt)}`;

  return (
    <Card style={{ marginBottom: space.sm }} onPress={onPress}>
      {player ? (
        <Row style={{ marginBottom: space.md }}>
          <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`Open ${player.name}`)} onPress={() => router.push(`/players/${player.userId}`)} style={{ flex: 1 }}>
            <Row>
              <Avatar photoUrl={player.photoUrl} size={36} label={`${player.name}'s profile photo`} />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong" numberOfLines={1}>{player.name}</T>
                <T variant="tiny">{when}{recordedWith ? ` · ${recordedWith}` : ''}</T>
              </View>
            </Row>
          </Pressable>
          {/* Report this post or photo, or block its author. Hidden on your own posts. */}
          <ContentMenu target={{ userId: player.userId, name: player.name, activityId: item.id, photoId: photo?.photoId }} />
        </Row>
      ) : null}
      <Row align="flex-start">
        <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={activityIcon(a.typeKey)} size={20} color={colors.text} />
        </View>
        <View style={{ flex: 1 }}>
          <T variant="heading" numberOfLines={1}>{title}</T>
          {!player ? <T variant="tiny">{when}{recordedWith ? ` · ${recordedWith}` : ''}</T> : null}
          {stats.length > 0 ? (
            <Row style={{ marginTop: space.sm }} gap={space.lg}>
              {stats.map((s) => (
                <View key={s.label}>
                  <T variant="label">{s.label}</T>
                  <T variant="bodyStrong" style={{ marginTop: 2 }}>{s.value}</T>
                </View>
              ))}
            </Row>
          ) : null}
        </View>
        {photo && !largePhoto ? <EventPhoto photoId={photo.photoId} width={56} height={56} label={`Photo from ${title}`} square /> : null}
        {!photo && !largePhoto && item.route ? <RouteOutline route={item.route} width={56} height={56} label={`Route of ${title}`} /> : null}
      </Row>
      {a.exercises?.length ? <ExerciseList exercises={a.exercises} limit={largePhoto || player ? 4 : 3} style={{ marginTop: space.md }} /> : null}
      {a.bjj ? <BjjPostBlock bjj={a.bjj} /> : null}
      {largePhoto && item.route ? (
        <View style={{ marginTop: space.md }}>
          <RoutePreview route={item.route} title={title} />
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

/** One set as text: "10 × 40 kg", "15 reps" or "45s". */
function setText(set: PublicExercise['sets'][number], units: UnitPrefs): string {
  if (set.holdSec) return `${set.holdSec}s`;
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
export function photoStats(a: ActivityPhoto['activity']): { label: string; value: string }[] {
  const st = a.stats;
  if (!st) return [];
  const out: { label: string; value: string }[] = [];
  const duration = a.durationSec ?? 0;
  if (st.distanceKm) out.push({ label: 'Distance', value: `${(Math.round(st.distanceKm * 100) / 100).toFixed(2)} km` });
  if (st.distanceKm && duration) {
    out.push(a.typeKey === 'cycling'
      ? { label: 'Avg speed', value: `${(st.distanceKm / (duration / 3600)).toFixed(1)} km/h` }
      : { label: 'Pace', value: formatPace(st.distanceKm, duration)! });
  }
  if (duration) out.push({ label: 'Time', value: formatDuration(duration) });
  if (st.elevationGainM) out.push({ label: 'Elevation', value: `${formatNumber(Math.round(st.elevationGainM))} m` });
  if (st.avgHeartRate) out.push({ label: 'Avg heart rate', value: `${Math.round(st.avgHeartRate)} bpm` });
  if (st.maxHeartRate) out.push({ label: 'Max heart rate', value: `${Math.round(st.maxHeartRate)} bpm` });
  if (st.avgPowerW) out.push({ label: 'Avg power', value: `${Math.round(st.avgPowerW)} W` });
  if (st.sets) out.push({ label: 'Sets', value: String(st.sets) });
  if (st.volumeKg) out.push({ label: 'Volume', value: `${formatNumber(Math.round(st.volumeKg))} kg` });
  if (st.rounds) out.push({ label: 'Rounds', value: String(st.rounds) });
  if (st.steps) out.push({ label: 'Steps', value: formatNumber(Math.round(st.steps)) });
  if (st.rpe) out.push({ label: 'Effort', value: `${st.rpe}/10` });
  return out;
}
