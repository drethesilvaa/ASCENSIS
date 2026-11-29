import { canHavePhoto, explainActivityXp, getActivityType, getExercise, sourceAppName } from '@ascensis/engine';
import { tr, useT } from '@/lib/i18n';
import { useQueuedMutation } from '@/api/training';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, View, useWindowDimensions } from 'react-native';
import { errorMessage } from '@/api/client';
import { useActivity, useActivityReactions, useMe, usePlayer, useDeleteActivity, useRemoveActivityPhoto, useReplaceActivityPhoto, useUploadActivityPhoto } from '@/api/hooks';
import { activitySummary, EventPhoto } from '@/components/game';
import { ReactionCount } from '@/components/game/Kudos';
import { RouteMap } from '@/components/game/RouteMap';
import { SaveRouteButton } from '@/components/game/SaveRouteButton';
import { BjjSessionDetail } from '@/components/game/BjjSession';
import { ShareActivitySheet, shareDataFromDetail, type ShareCardData } from '@/components/game/ShareCard';
import { rankName } from '@/lib/names';
import { canShareImages } from '@/services/shareImage';
import { RouteAccessNotice, routeCouldShow } from '@/components/game/RouteAccessNotice';
import type { ActivityDetail as ActivityData } from '@/api/types';
import { ProfilePhoto } from '@/components/art/Avatar';
import { activityIcon, Async, Button, Card, Icon, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
import { formatAssessmentValue, formatClock, formatDate, formatDuration, formatNumber, formatPace, formatTime, sourceLabel } from '@/lib/format';
import { formatDistance, formatSwim, formatWeight, useUnits } from '@/lib/units';
import { pickEventPhoto } from '@/services/photo';
import { colors, space } from '@/theme';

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
  const { id, share } = useLocalSearchParams<{ id: string; share?: string }>();
  const activity = useActivity(id);
  const remove = useQueuedMutation(useDeleteActivity(), (activityId: string) => ({ kind: 'delete', method: 'DELETE', path: `/activities/${activityId}`, label: t('a.act.deleteQueued') }));
  const uploadPhoto = useUploadActivityPhoto();
  const [confirming, setConfirming] = useState(false);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const [sharing, setSharing] = useState<ShareCardData | null>(null);
  const { width: screenWidth } = useWindowDimensions();
  const me = useMe();
  const player = usePlayer(me.data?.id);
  const p = player.data?.player;
  const athlete = p ? { name: p.name, rank: `${rankName(p.rankKey, p.rankName)} · Lv ${p.level}` } : null;
  // Held sessions are not shared until they are reviewed.
  const openShare = activity.data && canShareImages && activity.data.status !== 'flagged' ? () => setSharing(shareDataFromDetail(activity.data!, athlete)) : undefined;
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
    Alert.alert(t('a.act.removePhotoTitle'), t('a.act.removePhotoBody'), [
      { text: t('a.common.cancel'), style: 'cancel' },
      { text: t('a.act.removePhoto'), style: 'destructive', onPress: () => { setPhotoProblem(null); removePhoto.mutate({ id, photoId }, { onError: (error) => setPhotoProblem(errorMessage(error)) }); } },
    ]);
  };

  return (
    <Screen
      title={t('a.act.title')}
      back
      right={openShare ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('a.act.share')} hitSlop={12} onPress={openShare} style={{ padding: space.xs }}>
          <Icon name="share" size={24} />
        </Pressable>
      ) : undefined}
      refreshing={activity.isRefetching}
      onRefresh={() => void activity.refetch()}>
      <Async query={activity}>
        {(a) => {
          const type = getActivityType(a.typeKey);
          const m = a.metrics ?? {};
          const exercises = [...new Set((a.sets ?? []).map((s) => s.exerciseKey))];
          const hero = a.photos?.[0];
          return (
            <>
              {hero ? (
                <View style={{ marginBottom: space.md }}>
                  <EventPhoto photoId={hero.id} width={screenWidth - space.lg * 2} label={t('a.act.photoFrom', { date: formatDate(a.startedAt, false) })} />
                  {hero.caption ? <T variant="body" style={{ marginTop: space.sm }}>{hero.caption}</T> : null}
                </View>
              ) : null}
              <Card>
                <Row>
                  <Icon name={activityIcon(a.typeKey)} size={28} color={colors.gold} />
                  <View style={{ flex: 1 }}>
                    <T variant="title">{type?.name ?? a.typeKey}</T>
                    <T variant="small">{formatDate(a.startedAt)} · {formatTime(a.startedAt)}</T>
                  </View>
                  <T variant="numberSmall" color={(a.xp ?? 0) > 0 ? colors.gold : colors.textFaint}>{(a.xp ?? 0) > 0 ? `+${a.xp}` : '0'} XP</T>
                </Row>
                <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
                  <Pill label={sourceLabel[a.source] ?? a.source} icon={a.source === 'manual' ? 'edit' : 'link'} color={colors.textMuted} />
                  {a.sourceApp ? <Pill label={a.sourceDevice ? `${sourceAppName(a.sourceApp)} · ${a.sourceDevice}` : sourceAppName(a.sourceApp)!} color={colors.textMuted} /> : null}
                  {a.status === 'flagged' ? <Pill label={t('a.act.held')} color={colors.warning} icon="warning" /> : null}
                  {a.editedAt ? <Pill label={t('a.act.edited')} color={colors.textFaint} /> : null}
                </Row>
              </Card>

              {openShare ? (
                <Button label={t('a.act.share')} icon="share" variant="secondary" onPress={openShare} style={{ marginTop: space.md }} />
              ) : null}

              <Together activity={a} />

              {a.typeKey === 'bjj' ? <BjjSessionDetail activity={a} /> : null}

              {a.route ? (
                <Section title={t('a.act.route')}>
                  <RouteMap route={a.route} height={260} label={`${t('a.act.route')}: ${type?.name ?? a.typeKey}, ${formatDate(a.startedAt, false)}`} />
                  <T variant="tiny" style={{ marginTop: space.sm }}>{t('a.act.routeNote')}</T>
                  {a.savedRoute && a.savedRoute.id !== a.savedAs ? (
                    <T variant="small" color={colors.gold} style={{ marginTop: space.sm }} onPress={() => router.push(`/routes/${a.savedRoute!.id}`)}>{tr('Followed {name}', { name: a.savedRoute.name })}</T>
                  ) : null}
                  <SaveRouteButton activityId={a.id} typeKey={a.typeKey} startedAt={a.startedAt} savedAs={a.savedAs} style={{ marginTop: space.sm }} />
                </Section>
              ) : routeCouldShow(a) ? (
                <RouteAccessNotice activity={a} onLoaded={() => void activity.refetch()} />
              ) : null}

              {a.status === 'flagged' ? (
                <View style={{ marginTop: space.md }}>
                  <Notice tone="warning" title={t('a.act.held')}>
                    <View>{(a.validationIssues ?? []).filter((i) => i.severity === 'warning').map((i) => <T key={i.code} variant="small" color={colors.text}>• {i.message}</T>)}</View>
                  </Notice>
                  <Button label="Ask for a review" icon="flag" variant="secondary" small onPress={() => router.push({ pathname: '/reviews/new', params: { activityId: a.id, label: `${getActivityType(a.typeKey)?.name ?? a.typeKey} · ${formatDate(a.startedAt, false)}` } })} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
                </View>
              ) : null}

              <Section title={t('a.act.details')}>
                <Card>
                  <Line label={t('a.act.summary')} value={activitySummary(a, units)} />
                  <Line label={t('a.act.duration')} value={a.durationSec ? formatDuration(a.durationSec) : null} />
                  <Line label={t('a.act.distance')} value={m.distanceKm ? (a.typeKey === 'swimming' ? formatSwim(m.distanceKm * 1000, units.swim) : formatDistance(m.distanceKm, units.distance)) : null} />
                  <Line label={t('a.act.pace')} value={a.typeKey === 'running' && m.distanceKm ? formatPace(m.distanceKm, a.durationSec, units) : null} />
                  <Line label={t('a.act.hr')} value={m.avgHeartRate ? `${t('a.act.hrValue', { avg: m.avgHeartRate })}${m.maxHeartRate ? t('a.act.hrMax', { max: m.maxHeartRate }) : ''}` : null} />
                  <Line label={t('a.act.effort')} value={m.rpe ? `${m.rpe} / 10` : null} />
                  <Line label={t('a.act.elevation')} value={m.elevationGainM ? `${m.elevationGainM} m` : null} />
                  <Line label={t('a.act.power')} value={m.avgPowerW ? `${m.avgPowerW} W` : null} />
                  <Line label={t('a.act.rounds')} value={m.rounds && !m.bjj?.rolls?.length ? String(m.rounds) : null} />
                  <Line label={t('a.act.splits')} value={m.splitsSecPerKm?.length ? m.splitsSecPerKm.map((s) => formatClock(s)).join(' · ') : null} />
                  <Line label={t('a.act.sleepQuality')} value={m.sleepQuality ? `${m.sleepQuality} / 5` : null} />
                  <Line label={t('a.act.water')} value={m.waterMl ? `${m.waterMl} ml` : null} />
                  <Line label={t('a.act.steps')} value={m.steps ? formatNumber(Math.round(m.steps)) : null} />
                  {m.meals?.map((meal) => <Line key={meal.name} label={meal.name} value={(meal.items ?? []).map((i) => i.name).filter(Boolean).join(', ') || t('a.act.mealLogged')} />)}
                  {a.notes ? <T variant="lore" style={{ marginTop: space.sm, fontSize: 16, lineHeight: 22 }}>{a.notes}</T> : null}
                </Card>
              </Section>

              {canHavePhoto(a.typeKey) ? (
                <Section title={t('a.act.photos')}>
                  <Card>
                    <T variant="tiny" style={{ marginBottom: space.md }}>{t('a.act.photosNote')}</T>
                    {photoProblem ? <View style={{ marginBottom: space.sm }}><Notice tone="danger">{photoProblem}</Notice></View> : null}
                    {(a.photos ?? []).length === 0 ? (
                      <Button label={t('a.act.addPhoto')} icon="plus" variant="secondary" loading={uploadPhoto.isPending} onPress={() => void choosePhoto(false)} />
                    ) : (
                      <Row gap={space.sm}>
                        <Button label={t('a.act.changePhoto')} icon="edit" variant="secondary" small loading={replacePhoto.isPending} disabled={removePhoto.isPending} onPress={() => void choosePhoto(true)} style={{ flex: 1 }} />
                        <Button label={t('a.act.removePhoto')} icon="trash" variant="secondary" small loading={removePhoto.isPending} disabled={replacePhoto.isPending} onPress={() => confirmRemovePhoto(a.photos![0]!.id)} style={{ flex: 1 }} />
                      </Row>
                    )}
                  </Card>
                </Section>
              ) : null}

              {exercises.length > 0 ? (
                <Section title={t('a.act.sets')}>
                  <Card>
                    {exercises.map((key) => (
                      <View key={key} style={{ marginBottom: space.sm }}>
                        <T variant="bodyStrong">{getExercise(key)?.name ?? key}</T>
                        <T variant="small">
                          {(a.sets ?? []).filter((s) => s.exerciseKey === key).map((s) => `${s.isWarmup ? 'W ' : ''}${s.holdSec ? `${s.holdSec}s` : `${s.reps}${s.weightKg ? ` × ${formatWeight(s.weightKg, units.weight)}` : ''}`}${s.effort != null ? ` · ${t('a.sets.rpe')} ${s.effort}` : ''}`).join('   ·   ')}
                        </T>
                      </View>
                    ))}
                  </Card>
                </Section>
              ) : null}

              {a.xpEntries.length > 0 ? (
                <Section title={t('a.act.xp')}>
                  <Card>
                    {a.xpEntries.map((e) => (
                      <Row key={e.id} style={{ justifyContent: 'space-between', paddingVertical: space.xs }} align="flex-start">
                        <T variant="small" style={{ flex: 1 }}>{e.reason}</T>
                        <T variant="body" color={e.amount > 0 ? colors.gold : colors.textFaint}>{e.amount > 0 ? `+${e.amount}` : '0'}</T>
                      </Row>
                    ))}
                  </Card>
                </Section>
              ) : (
                <Section title={t('a.act.xp')}>
                  <Card>
                    {/* No ledger entry: say why instead of a bare 0 (A5). */}
                    <T variant="small">{explainActivityXp({ typeKey: a.typeKey, status: a.status as 'accepted' | 'flagged' | 'rejected' | 'duplicate' }).reason}</T>
                  </Card>
                </Section>
              )}

              {a.assessments.length > 0 ? (
                <Section title={t('a.act.evidence')}>
                  <Card>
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
                  </Card>
                </Section>
              ) : null}

              {a.records.some((r) => r.isRecord) ? (
                <Section title={t('a.act.records')}>
                  <Card>{a.records.filter((r) => r.isRecord).map((r) => <Row key={r.id} style={{ paddingVertical: space.xs }}><Icon name="bolt" size={18} color={colors.gold} /><T variant="body" style={{ flex: 1 }}>{r.label}</T><T variant="bodyStrong">{formatAssessmentValue(r.value, r.unit, units)}</T></Row>)}</Card>
                </Section>
              ) : null}

              <View style={{ marginTop: space.xl, gap: space.sm }}>
                {remove.error ? <Notice tone="danger">{errorMessage(remove.error)}</Notice> : null}
                <Button label={a.source === 'manual' ? t('a.act.edit') : t('a.act.addNote')} icon="edit" variant="secondary" onPress={() => router.push({ pathname: '/log/[type]', params: { type: a.typeKey, id: a.id } })} />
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
            </>
          );
        }}
      </Async>
      <ShareActivitySheet data={sharing} onClose={() => setSharing(null)} />
    </Screen>
  );
}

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
