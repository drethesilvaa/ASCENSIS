import { isWorkingSet } from '@ascensis/engine';
import { SET_STYLE_NAMES, setGround, type SetStyle, ACTIVITY_TYPES, canHavePhoto, confirmableResult, explainActivityXp, getActivityType, getExercise, isEditableSource, maxHeartRateForAge, shortSessionNote, sourceAppName } from '@ascensis/engine';
import { tr, trMaybe, useT } from '@/lib/i18n';
import { useQueuedMutation, useTrainingPreferences } from '@/api/training';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Modal, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { errorMessage } from '@/api/client';
import { useActivities, useActivity, useActivityReactions, useMe, usePlayer, useDeleteActivity, useRemoveActivityPhoto, useReplaceActivityPhoto, useUploadActivityPhoto, useUpdateActivity } from '@/api/hooks';
import { activitySummary, EventPhoto } from '@/components/game';
import { ReactionCount } from '@/components/game/Kudos';
import { HeatmapSection } from '@/components/game/HeatmapCard';
import { PitchFormatPicker } from '@/components/game/PitchFormatPicker';
import { RouteMap } from '@/components/game/RouteMap';
import { SaveRouteButton } from '@/components/game/SaveRouteButton';
import { RouteSharingNote } from '@/components/game/RouteSharingNote';
import { BjjSessionDetail } from '@/components/game/BjjSession';
import { canShare } from '@/components/share/logic';
import { ShareActivitySheet, shareDataFromDetail, type ShareCardData } from '@/components/game/ShareCard';
import { rankName } from '@/lib/names';
import { confirmHref, trackPromptTap, usePromptSeen } from '@/lib/assessmentLinks';
import { canShareImages } from '@/services/shareImage';
import { describeBlock } from '@/components/coach/WorkoutView';
import { useWodSummary } from '@/components/game/WodFields';
import { MatchCard, matchCardApplies } from '@/components/game/MatchCard';
import { HeartRateMissingNotice, heartRateMissing } from '@/components/game/HeartRateMissingNotice';
import { RouteAccessNotice, routeCouldShow } from '@/components/game/RouteAccessNotice';
import type { ActivityDetail as ActivityData } from '@/api/types';
import { ProfilePhoto } from '@/components/art/Avatar';
import { activityIcon, Async, Button, Card, Field, Icon, ListItem, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
import { HeaderButton, MetricGrid, sessionKicker, sessionMetrics, SessionCard, SessionPage, SessionSection, HeartRateCurveCard, SplitsCard, SummaryRing, ZoneCard } from '@/components/session/SessionKit';
import { formatAssessmentValue, formatClock, formatDate, formatTime, sourceLabel } from '@/lib/format';
import { formatWeight, useUnits } from '@/lib/units';
import { pickEventPhoto } from '@/services/photo';
import { colors, space } from '@/theme';
import { ACTIVITY_GROUPS, matchesQuery } from '@/lib/activityPicker';
import { dialog } from '@/lib/dialog';

function Line({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <Row style={{ justifyContent: 'space-between', paddingVertical: space.xs }}>
      <T variant="small">{label}</T>
      <T variant="body">{value}</T>
    </Row>
  );
}

export default function ActivityDetail() {
  const { t } = useT();
  const units = useUnits();
  const wodSummary = useWodSummary();
  const { id, share } = useLocalSearchParams<{ id: string; share?: string }>();
  const activity = useActivity(id);
  const remove = useQueuedMutation(useDeleteActivity(), (activityId: string) => ({ kind: 'delete', method: 'DELETE', path: `/activities/${activityId}`, label: t('a.act.deleteQueued') }));
  const classify = useUpdateActivity(id ?? '');
  const recentActivities = useActivities();
  const [sportPickerOpen, setSportPickerOpen] = useState(false);
  const [sportQuery, setSportQuery] = useState('');
  const uploadPhoto = useUploadActivityPhoto();
  const [confirming, setConfirming] = useState(false);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const [sharing, setSharing] = useState<ShareCardData | null>(null);
  const { width: screenWidth } = useWindowDimensions();
  const me = useMe();
  const prefs = useTrainingPreferences();
  const player = usePlayer(me.data?.id);
  const p = player.data?.player;
  const athlete = p ? { name: p.name, rank: `${rankName(p.rankKey, p.rankName)} · Lv ${p.level}` } : null;
  // Held sessions are not shared until they are reviewed.
  // Nor is a log with nothing to draw (a habit, a glass of water without a photo).
  const shareData = activity.data && canShareImages && activity.data.status !== 'flagged' ? shareDataFromDetail(activity.data, athlete, units) : null;
  const openShare = shareData && canShare(shareData) ? () => setSharing(shareData) : undefined;
  // Opened from "Share session" right after logging: go straight to the share sheet, once.
  const autoShared = useRef(false);
  const ready = !!openShare && (share !== '1' || !!p);
  useEffect(() => {
    if (share === '1' && ready && !autoShared.current) { autoShared.current = true; openShare?.(); }
    // Runs once when everything is loaded; the ref stops repeats.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [share, ready]);

  const replacePhoto = useReplaceActivityPhoto();
  const removePhoto = useRemoveActivityPhoto();

  /** Pick a photo and attach it, replacing the current one when there is one. */
  const choosePhoto = async (replace: boolean) => {
    setPhotoProblem(null);
    try {
      const picked = await pickEventPhoto();
      if (!picked || !id) return;
      if (replace) await replacePhoto.mutateAsync({ id, data: picked.base64 });
      else await uploadPhoto.mutateAsync({ id, data: picked.base64 });
    } catch (error) {
      setPhotoProblem(errorMessage(error));
    }
  };

  const confirmRemovePhoto = (photoId: string) => {
    if (!id) return;
    dialog.alert(t('a.act.removePhotoTitle'), t('a.act.removePhotoBody'), [
      { text: t('a.common.cancel'), style: 'cancel' },
      { text: t('a.act.removePhoto'), style: 'destructive', onPress: () => { setPhotoProblem(null); removePhoto.mutate({ id, photoId }, { onError: (error) => setPhotoProblem(errorMessage(error)) }); } },
    ]);
  };

  const a = activity.data;
  if (!a) {
    return (
      <Screen title={t('a.act.title')} back>
        <Async query={activity}>{() => null}</Async>
      </Screen>
    );
  }

  const type = getActivityType(a.typeKey);

  const recentKeys = [...new Set((recentActivities.data?.items ?? []).map((item) => item.typeKey))];
  const sportTypes = ACTIVITY_TYPES.filter((item) => item.category !== 'lifestyle');
  const needle = sportQuery.trim().toLowerCase();
  const visibleTypes = sportTypes.filter((item) => matchesQuery(needle, item.name, item.key));
  const chooseImportedSport = (typeKey: string) => {
    const selected = sportTypes.find((item) => item.key === typeKey);
    if (!selected || typeKey === a.typeKey) return;
    dialog.alert(
      t('a.act.confirmSportTitle'),
      t('a.act.confirmSportBody', { sport: tr(selected.name) }),
      [
        { text: t('a.common.cancel'), style: 'cancel' },
        { text: t('a.act.confirmSport'), onPress: () => { setSportPickerOpen(false); setSportQuery(''); classify.mutate({ typeKey }, { onSuccess: () => void activity.refetch() }); } },
      ],
    );
  };
  const m = a.metrics ?? {};
  // Zones are read against 220 − age; a missing birth year uses the common default (the watch does the same).
  const birthYear = prefs.data?.birthYear;
  const zoneMax = maxHeartRateForAge(birthYear ? new Date().getFullYear() - birthYear : null);
  const exercises = [...new Set((a.sets ?? []).map((s) => s.exerciseKey))];
  const hero = a.photos?.[0];
  const xp = a.xp ?? 0;
  const rolls = !!m.bjj?.rolls?.length;
  const workSets = (a.sets ?? []).filter(isWorkingSet);
  const volumeKg = workSets.reduce((sum, s) => sum + (s.reps ?? 0) * (s.weightKg ?? 0), 0);
  const grid = sessionMetrics(
    { typeKey: a.typeKey, durationSec: a.durationSec, distanceKm: m.distanceKm, elevationGainM: m.elevationGainM, avgHeartRate: m.avgHeartRate, maxHeartRate: m.maxHeartRate, rounds: rolls ? null : m.rounds, setCount: workSets.length || null, volumeKg: volumeKg || null, rpe: m.rpe, avgPowerW: m.avgPowerW, energyKcal: m.caloriesKcal, steps: m.steps },
    units,
    { distanceSport: !!m.distanceKm },
  );
  const pill = a.status === 'flagged' ? { label: t('a.act.held').toUpperCase(), tone: colors.warning } : xp > 0 ? { label: `+${xp} XP`, tone: colors.gold } : null;
  const details = [
    m.sleepQuality ? { label: t('a.act.sleepQuality'), value: `${m.sleepQuality} / 5` } : null,
    m.waterMl ? { label: t('a.act.water'), value: `${m.waterMl} ml` } : null,
    ...(m.meals ?? []).map((meal) => ({ label: meal.name, value: (meal.items ?? []).map((i) => i.name).filter(Boolean).join(', ') || t('a.act.mealLogged') })),
  ].filter((x): x is { label: string; value: string } => !!x);

  return (
    <SessionPage
      header={{
        typeKey: a.typeKey,
        title: type ? tr(type.name) : a.typeKey,
        kicker: sessionKicker([sourceLabel[a.source] ?? a.source, formatDate(a.startedAt, false), formatTime(a.startedAt)]),
        pill,
        leading: 'back',
        right: openShare ? <HeaderButton icon="share" label={t('a.act.share')} onPress={openShare} /> : undefined,
      }}
      refreshing={activity.isRefetching}
      onRefresh={() => void activity.refetch()}>
      {a.durationSec ? (
        <SummaryRing
          label={a.source === 'live' ? tr('ACTIVE TIME') : tr('DURATION')}
          value={formatClock(a.durationSec)}
          sub={xp > 0 ? `+${xp} XP` : activitySummary(a, units)}
          subTone={xp > 0 ? colors.gold : colors.textMuted}
          tone={a.status === 'flagged' ? colors.warning : colors.gold}
        />
      ) : (
        <T variant="body" center color={colors.textMuted}>{activitySummary(a, units)}</T>
      )}

      <Row gap={space.sm} style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
        <Pill label={sourceLabel[a.source] ?? a.source} icon={a.source === 'manual' ? 'edit' : a.source === 'live' ? 'check' : 'link'} color={a.source === 'live' ? colors.success : colors.textMuted} />
        {a.sourceApp ? <Pill label={a.sourceDevice ? `${sourceAppName(a.sourceApp)} · ${a.sourceDevice}` : sourceAppName(a.sourceApp)!} color={colors.textMuted} /> : null}
        {a.editedAt ? <Pill label={t('a.act.edited')} color={colors.textFaint} /> : null}
      </Row>

      {grid.length ? <MetricGrid items={grid} /> : null}

      {a.typeKey === 'other_sport' ? (
        <Notice tone="warning" title={t('a.act.sportUnknown')}>
          <T variant="small">{t('a.act.chooseSportQuestion')}</T>
          <Button label={t('a.act.chooseSport')} variant="secondary" small loading={classify.isPending} onPress={() => setSportPickerOpen(true)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
        </Notice>
      ) : null}

      {a.status === 'flagged' ? (
        <View>
          <Notice tone="warning" title={t('a.act.held')}>
            <View>{(a.validationIssues ?? []).filter((i) => i.severity === 'warning').map((i) => <T key={i.code} variant="small" color={colors.text}>• {i.message}</T>)}</View>
          </Notice>
          <Button label="Ask for a review" icon="flag" variant="secondary" small onPress={() => router.push({ pathname: '/reviews/new', params: { activityId: a.id, label: `${getActivityType(a.typeKey)?.name ?? a.typeKey} · ${formatDate(a.startedAt, false)}` } })} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
        </View>
      ) : null}

      {a.route ? (
        <SessionSection label={tr('ROUTE')}>
          <RouteMap route={a.route} sport={a.typeKey} heatmap={m.heatmap} pitchFormat={m.pitchFormat} height={260} label={`${t('a.act.route')}: ${type?.name ?? a.typeKey}, ${formatDate(a.startedAt, false)}`} />
          <RouteSharingNote />
          {a.savedRoute && a.savedRoute.id !== a.savedAs ? (
            <T variant="small" color={colors.gold} style={{ marginTop: space.sm }} onPress={() => router.push(`/routes/${a.savedRoute!.id}`)}>{tr('Followed {name}', { name: a.savedRoute.name })}</T>
          ) : null}
          <SaveRouteButton activityId={a.id} typeKey={a.typeKey} startedAt={a.startedAt} savedAs={a.savedAs} style={{ marginTop: space.sm }} />
        </SessionSection>
      ) : routeCouldShow(a) ? (
        <RouteAccessNotice activity={a} onLoaded={() => void activity.refetch()} />
      ) : null}

      <PitchFormatPicker activity={a} onSaved={() => void activity.refetch()} />
      <HeatmapSection activity={a} onLoaded={() => void activity.refetch()} />

      {m.splitsSecPerKm?.length ? <SplitsCard splitsSecPerKm={m.splitsSecPerKm} units={units} /> : null}
      {m.hrSeries && m.hrSeries.length >= 3 ? <HeartRateCurveCard series={m.hrSeries} avg={m.avgHeartRate} max={m.maxHeartRate} maxHeartRate={zoneMax} /> : m.avgHeartRate ? <ZoneCard heartRate={m.avgHeartRate} max={m.maxHeartRate} caption={tr('Average heart rate')} zoneMax={zoneMax} /> : heartRateMissing(a) ? <HeartRateMissingNotice activity={a} onLoaded={() => void activity.refetch()} /> : null}

      {m.wod ? (
        <SessionSection label="WOD">
          <T variant="body">{wodSummary(m.wod, m.rounds)}</T>
          {m.wod.blocks?.map((b, i) => <T key={i} variant="small">{describeBlock(b, units)}</T>)}
        </SessionSection>
      ) : null}

      {m.grade ? (
        <SessionSection label={tr('HARDEST GRADE')}>
          <SessionCard><T variant="heading" verbatim>{m.grade}</T></SessionCard>
        </SessionSection>
      ) : null}

      {matchCardApplies(a) ? <MatchCard activity={a} onSaved={() => void activity.refetch()} /> : null}

      <Together activity={a} />
      {a.status === 'accepted' && type && type.category !== 'lifestyle' && me.data ? (
        <Button label={tr('See what friends see')} icon="lock" variant="secondary" small onPress={() => router.push(`/sessions/${a.id}?userId=${me.data!.id}`)} />
      ) : null}
      {a.typeKey === 'bjj' ? <BjjSessionDetail activity={a} /> : null}

      {exercises.length > 0 ? (
        <SessionSection label={t('a.act.sets').toUpperCase()}>
          <SessionCard>
            {exercises.map((key) => (
              <View key={key} style={{ marginBottom: space.sm }}>
                <T variant="bodyStrong">{getExercise(key)?.name ?? key}</T>
                <T variant="small">
                  {(a.sets ?? []).filter((s) => s.exerciseKey === key).map((s) => `${s.isWarmup ? 'W ' : ''}${s.holdSec ? `${s.holdSec}s` : getExercise(s.exerciseKey)?.mode === 'cardio' ? setGround(s) : `${s.reps}${s.weightKg ? ` × ${formatWeight(s.weightKg, units.weight)}` : ''}${s.distanceM ? ` · ${setGround(s)}` : ''}`}${[s.style ? trMaybe(SET_STYLE_NAMES[s.style as SetStyle]) : null, s.tempo, s.percent1rm ? `${s.percent1rm}%` : null, s.heightCm ? `${s.heightCm} cm` : null, s.complex].filter(Boolean).map((x) => ` · ${x}`).join('')}${s.effort != null ? ` · ${t('a.sets.rpe')} ${s.effort}` : ''}`).join('   ·   ')}
                </T>
              </View>
            ))}
          </SessionCard>
        </SessionSection>
      ) : null}

      {details.length || a.notes ? (
        <SessionSection label={t('a.act.details').toUpperCase()}>
          <SessionCard>
            {details.map((d) => <Line key={d.label} label={d.label} value={d.value} />)}
            {a.notes ? <T variant="lore" style={{ marginTop: details.length ? space.sm : 0, fontSize: 16, lineHeight: 22 }}>{a.notes}</T> : null}
          </SessionCard>
        </SessionSection>
      ) : null}

      {hero || canHavePhoto(a.typeKey) ? (
        <SessionSection label={t('a.act.photos').toUpperCase()}>
          {hero ? (
            <View style={{ marginBottom: space.sm }}>
              <EventPhoto photoId={hero.id} width={screenWidth - space.lg * 2} label={t('a.act.photoFrom', { date: formatDate(a.startedAt, false) })} />
              {hero.caption ? <T variant="body" style={{ marginTop: space.sm }}>{hero.caption}</T> : null}
            </View>
          ) : <T variant="tiny" style={{ marginBottom: space.sm }}>{t('a.act.photosNote')}</T>}
          {photoProblem ? <View style={{ marginBottom: space.sm }}><Notice tone="danger">{photoProblem}</Notice></View> : null}
          {canHavePhoto(a.typeKey) ? (
            (a.photos ?? []).length === 0 ? (
              <Button label={t('a.act.addPhoto')} icon="plus" variant="secondary" loading={uploadPhoto.isPending} onPress={() => void choosePhoto(false)} />
            ) : (
              <Row gap={space.sm}>
                <Button label={t('a.act.changePhoto')} icon="edit" variant="secondary" small loading={replacePhoto.isPending} disabled={removePhoto.isPending} onPress={() => void choosePhoto(true)} style={{ flex: 1 }} />
                <Button label={t('a.act.removePhoto')} icon="trash" variant="secondary" small loading={removePhoto.isPending} disabled={replacePhoto.isPending} onPress={() => confirmRemovePhoto(a.photos![0]!.id)} style={{ flex: 1 }} />
              </Row>
            )
          ) : null}
        </SessionSection>
      ) : null}

      <SessionSection label={t('a.act.xp').toUpperCase()}>
        <SessionCard>
          {a.xpEntries.length > 0 ? a.xpEntries.map((e) => (
            <Row key={e.id} style={{ justifyContent: 'space-between', paddingVertical: space.xs }} align="flex-start">
              <T variant="small" style={{ flex: 1 }}>{e.reason}</T>
              <T variant="body" color={e.amount > 0 ? colors.gold : colors.textFaint}>{e.amount > 0 ? `+${e.amount}` : '0'}</T>
            </Row>
          )) : (
            // No ledger entry: say why instead of a bare 0 (A5).
            <T variant="small">{explainActivityXp({ typeKey: a.typeKey, status: a.status as 'accepted' | 'flagged' | 'rejected' | 'duplicate' }).reason}</T>
          )}
        </SessionCard>
        {a.status === 'accepted' && xp === 0 && shortSessionNote(a.typeKey, a.durationSec) ? (
          <T variant="small" color={colors.textMuted} style={{ marginTop: space.sm }}>{tr(shortSessionNote(a.typeKey, a.durationSec)!)}</T>
        ) : null}
      </SessionSection>

      {a.assessments.length > 0 ? (
        <SessionSection label={t('a.act.evidence').toUpperCase()}>
          <SessionCard>
            {a.assessments.map((e) => (
              <View key={e.id} style={{ paddingVertical: space.xs }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <T variant="body" style={{ flex: 1 }}>{e.typeName}</T>
                  <T variant="body">{formatAssessmentValue(e.rawValue, e.unit, units)} → <T variant="bodyStrong" color={colors.gold}>{Math.round(e.score)}</T></T>
                </Row>
                {e.note ? <T variant="tiny">{e.note}</T> : null}
              </View>
            ))}
            <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.act.evidenceNote')}</T>
          </SessionCard>
        </SessionSection>
      ) : null}

      <ConfirmAsTest activity={a} />

      {a.records.some((r) => r.isRecord) ? (
        <SessionSection label={t('a.act.records').toUpperCase()}>
          <SessionCard>{a.records.filter((r) => r.isRecord).map((r) => <Row key={r.id} style={{ paddingVertical: space.xs }}><Icon name="bolt" size={18} color={colors.gold} /><T variant="body" style={{ flex: 1 }}>{r.label}</T><T variant="bodyStrong">{formatAssessmentValue(r.value, r.unit, units)}</T></Row>)}</SessionCard>
        </SessionSection>
      ) : null}

      <View style={{ marginTop: space.lg, gap: space.sm }}>
        {remove.error ? <Notice tone="danger">{errorMessage(remove.error)}</Notice> : null}
        {openShare ? <Button label={t('a.act.share')} icon="share" onPress={openShare} /> : null}
        <Button label={isEditableSource(a.source) ? t('a.act.edit') : t('a.act.addNote')} icon="edit" variant="secondary" onPress={() => router.push({ pathname: '/log/[type]', params: { type: a.typeKey, id: a.id } })} />
        {confirming ? (
          <Card accent={colors.danger}>
            <T variant="heading">{t('a.act.deleteTitle')}</T>
            <T variant="small" style={{ marginTop: space.xs }}>{t('a.act.deleteBody')}</T>
            <Row style={{ marginTop: space.md }}>
              <Button label={t('a.act.keep')} variant="ghost" onPress={() => setConfirming(false)} style={{ flex: 1 }} />
              <Button label={t('a.act.delete')} variant="danger" loading={remove.isPending} onPress={() => remove.mutate(a.id, { onSuccess: () => router.back(), onQueued: () => router.back() })} style={{ flex: 1 }} />
            </Row>
          </Card>
        ) : (
          <Button label={t('a.act.delete')} icon="trash" variant="ghost" onPress={() => setConfirming(true)} />
        )}
      </View>
      <ShareActivitySheet data={sharing} onClose={() => setSharing(null)} />
      <Modal visible={sportPickerOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setSportPickerOpen(false)}>
        <View style={styles.picker}>
          <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
            <View><T variant="heading">{t('a.act.chooseSport')}</T><T variant="small">{t('a.act.chooseSportQuestion')}</T></View>
            <Button label={t('a.common.cancel')} variant="ghost" small onPress={() => setSportPickerOpen(false)} />
          </Row>
          <Field label={t('a.log.search')} value={sportQuery} onChangeText={setSportQuery} placeholder={t('a.log.searchPlaceholder')} autoCorrect={false} />
          <ScrollView contentContainerStyle={{ paddingBottom: space.xl }} keyboardShouldPersistTaps="handled">
            {recentKeys.length > 0 && !needle ? (
              <Section title={t('a.log.recent')}>
                {recentKeys.map((key) => { const item = sportTypes.find((type) => type.key === key); return item ? <SportChoice key={`recent-${key}`} item={item} onPress={chooseImportedSport} /> : null; })}
              </Section>
            ) : null}
            {ACTIVITY_GROUPS.filter((group) => group.category !== 'lifestyle').map((group) => {
              const items = visibleTypes.filter((item) => item.category === group.category && !(!needle && recentKeys.includes(item.key)));
              if (!items.length) return null;
              return <Section key={group.category} title={t(group.title)}>{items.map((item) => <SportChoice key={item.key} item={item} onPress={chooseImportedSport} />)}</Section>;
            })}
            {visibleTypes.length === 0 ? <T variant="small" color={colors.textMuted} style={{ marginTop: space.xxl }}>{t('a.log.noMatches')}</T> : null}
          </ScrollView>
        </View>
      </Modal>
    </SessionPage>
  );
}

function SportChoice({ item, onPress }: { item: { key: string; name: string }; onPress: (key: string) => void }) {
  return <ListItem icon={activityIcon(item.key)} title={tr(item.name)} onPress={() => onPress(item.key)} />;
}

const styles = StyleSheet.create({
  picker: { flex: 1, backgroundColor: colors.bg, padding: space.lg },
});

const TAG_STATUS = { pending: 'Asked', accepted: 'Added to their log', declined: 'Not added' } as const;

/** Who trained together, and friends' kudos. */
function Together({ activity: a }: { activity: ActivityData }) {
  const [showWho, setShowWho] = useState(false);
  const who = useActivityReactions(a.id, showWho);
  const friends = a.taggedFriends ?? [];
  const reactions = a.reactions;
  if (!a.taggedBy && friends.length === 0 && !reactions?.total) return null;
  return (
    <Section title="With friends">
      {a.taggedBy ? (
        <Notice title={`${a.taggedBy.name} tagged you`}>
          This is your own copy of the session. Edit anything that was different for you; theirs stays as it is.
        </Notice>
      ) : null}
      {friends.length > 0 || reactions?.total ? (
        <Card>
          {friends.map((f) => (
            <Row key={f.player.userId} style={{ paddingVertical: space.xs }}>
              <View style={{ width: 28, height: 28, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.surfaceRaised }}>
                <ProfilePhoto photoUrl={f.player.photoUrl} width={28} height={28} label={f.player.name} />
              </View>
              <T variant="body" style={{ flex: 1 }} onPress={() => router.push(`/players/${f.player.userId}`)}>{f.player.name}</T>
              <T variant="tiny" color={f.status === 'accepted' ? colors.success : colors.textMuted}>{TAG_STATUS[f.status]}</T>
            </Row>
          ))}
          {reactions?.total ? (
            <View style={{ marginTop: friends.length ? space.sm : 0, paddingTop: friends.length ? space.sm : 0, borderTopWidth: friends.length ? 1 : 0, borderTopColor: colors.line }}>
              <Row>
                <T variant="label" style={{ flex: 1 }}>Kudos</T>
                <ReactionCount reactions={reactions} onPress={() => setShowWho((v) => !v)} />
              </Row>
              {showWho ? (who.data?.items ?? []).map((item) => (
                <Row key={item.player.userId} style={{ paddingVertical: space.xs }}>
                  <T variant="body">{item.emoji}</T>
                  <T variant="body" style={{ flex: 1 }} onPress={() => router.push(`/players/${item.player.userId}`)}>{item.player.name}</T>
                </Row>
              )) : null}
            </View>
          ) : null}
        </Card>
      ) : null}
    </Section>
  );
}

/**
 * R8: "That run counts as a 5 km in 27:39. Was it all-out? Record it as a
 * test." Shown on the athlete's own accepted session when it produced a
 * training value that has a standardized test of its own.
 */
function ConfirmAsTest({ activity }: { activity: ActivityData }) {
  const { t } = useT();
  const units = useUnits();
  const pick = activity.status === 'accepted' ? confirmableResult(activity.assessments.map((e) => ({ typeKey: e.typeKey, rawValue: e.rawValue, source: e.source }))) : null;
  usePromptSeen('activity_nudge', null, !!pick);
  if (!pick) return null;
  const unit = activity.assessments.find((e) => e.typeKey === pick.typeKey)?.unit ?? 'sec';
  const value = formatAssessmentValue(pick.rawValue, unit, units);
  const key = pick.kind === 'effort' ? 'a.confirm.effort' : activity.typeKey === 'swimming' ? 'a.confirm.swim' : 'a.confirm.run';
  const open = () => {
    trackPromptTap('activity_nudge', 'test');
    router.push(confirmHref(pick.typeKey, 'activity_nudge', { value: pick.rawValue, at: activity.startedAt, activityId: activity.id }));
  };
  return (
    <Card accent={colors.gold} style={{ marginTop: space.md }}>
      <Row gap={space.sm} align="flex-start">
        <Icon name="ruler" color={colors.gold} />
        <T variant="small" color={colors.text} style={{ flex: 1 }}>{t(key, { label: trMaybe(pick.label), value })}</T>
      </Row>
      <Button label={t('a.confirm.button')} small variant="secondary" onPress={open} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
    </Card>
  );
}
