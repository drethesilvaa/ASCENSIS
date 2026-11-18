import { explainActivityXp, getActivityType, getExercise } from '@ascensis/engine';
import { useQueuedMutation } from '@/api/training';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useActivity, useDeleteActivity, useUploadActivityPhoto } from '@/api/hooks';
import { activitySummary, EventPhoto } from '@/components/game';
import { activityIcon, Async, Button, Card, Icon, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
import { formatAssessmentValue, formatClock, formatDate, formatDuration, formatPace, formatTime, sourceLabel } from '@/lib/format';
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
  const units = useUnits();
  const { id } = useLocalSearchParams<{ id: string }>();
  const activity = useActivity(id);
  const remove = useQueuedMutation(useDeleteActivity(), (activityId: string) => ({ kind: 'delete', method: 'DELETE', path: `/activities/${activityId}`, label: 'Delete an activity' }));
  const uploadPhoto = useUploadActivityPhoto();
  const [confirming, setConfirming] = useState(false);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);

  const addPhoto = async () => {
    setPhotoProblem(null);
    try {
      const picked = await pickEventPhoto();
      if (picked && id) await uploadPhoto.mutateAsync({ id, data: picked.base64 });
    } catch (error) {
      setPhotoProblem(errorMessage(error));
    }
  };

  return (
    <Screen title="Activity" back refreshing={activity.isRefetching} onRefresh={() => void activity.refetch()}>
      <Async query={activity}>
        {(a) => {
          const type = getActivityType(a.typeKey);
          const m = a.metrics ?? {};
          const exercises = [...new Set((a.sets ?? []).map((s) => s.exerciseKey))];
          return (
            <>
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
                  {a.sourceApp ? <Pill label={a.sourceDevice ? `${a.sourceApp} · ${a.sourceDevice}` : a.sourceApp} color={colors.textMuted} /> : null}
                  {a.status === 'flagged' ? <Pill label="Held for review" color={colors.warning} icon="warning" /> : null}
                  {a.editedAt ? <Pill label="Edited" color={colors.textFaint} /> : null}
                </Row>
              </Card>

              {a.status === 'flagged' ? (
                <View style={{ marginTop: space.md }}>
                  <Notice tone="warning" title="Held for review">
                    <View>{(a.validationIssues ?? []).filter((i) => i.severity === 'warning').map((i) => <T key={i.code} variant="small" color={colors.text}>• {i.message}</T>)}</View>
                  </Notice>
                </View>
              ) : null}

              <Section title="Details">
                <Card>
                  <Line label="Summary" value={activitySummary(a, units)} />
                  <Line label="Duration" value={a.durationSec ? formatDuration(a.durationSec) : null} />
                  <Line label="Distance" value={m.distanceKm ? (a.typeKey === 'swimming' ? formatSwim(m.distanceKm * 1000, units.swim) : formatDistance(m.distanceKm, units.distance)) : null} />
                  <Line label="Pace" value={a.typeKey === 'running' && m.distanceKm ? formatPace(m.distanceKm, a.durationSec, units) : null} />
                  <Line label="Heart rate" value={m.avgHeartRate ? `${m.avgHeartRate} bpm avg${m.maxHeartRate ? ` · ${m.maxHeartRate} max` : ''}` : null} />
                  <Line label="Effort" value={m.rpe ? `${m.rpe} / 10` : null} />
                  <Line label="Elevation gain" value={m.elevationGainM ? `${m.elevationGainM} m` : null} />
                  <Line label="Average power" value={m.avgPowerW ? `${m.avgPowerW} W` : null} />
                  <Line label="Rounds" value={m.rounds ? String(m.rounds) : null} />
                  <Line label="Splits" value={m.splitsSecPerKm?.length ? m.splitsSecPerKm.map((s) => formatClock(s)).join(' · ') : null} />
                  <Line label="Sleep quality" value={m.sleepQuality ? `${m.sleepQuality} / 5` : null} />
                  <Line label="Water" value={m.waterMl ? `${m.waterMl} ml` : null} />
                  {m.meals?.map((meal) => <Line key={meal.name} label={meal.name} value={(meal.items ?? []).map((i) => i.name).filter(Boolean).join(', ') || 'Logged'} />)}
                  {a.notes ? <T variant="lore" style={{ marginTop: space.sm, fontSize: 16, lineHeight: 22 }}>{a.notes}</T> : null}
                </Card>
              </Section>

              {['fitness', 'sport'].includes(a.category) ? (
                <Section title="Event photos">
                  <Card>
                    <T variant="tiny" style={{ marginBottom: space.md }}>Keep a visual record of the moments behind this event. Photos are shared only with accepted friends when you allow it in Privacy.</T>
                    {(a.photos ?? []).length > 0 ? (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm, paddingBottom: space.sm }}>
                        {(a.photos ?? []).map((photo) => <EventPhoto key={photo.id} photoId={photo.id} width={132} height={132} label={`Photo from ${formatDate(a.startedAt, false)}`} />)}
                      </ScrollView>
                    ) : null}
                    {photoProblem ? <View style={{ marginBottom: space.sm }}><Notice tone="danger">{photoProblem}</Notice></View> : null}
                    {(a.photos ?? []).length === 0 ? <Button label="Add a photo" icon="plus" variant="secondary" loading={uploadPhoto.isPending} onPress={() => void addPhoto()} /> : <T variant="tiny">One event photo is attached to this activity.</T>}
                  </Card>
                </Section>
              ) : null}

              {exercises.length > 0 ? (
                <Section title="Sets">
                  <Card>
                    {exercises.map((key) => (
                      <View key={key} style={{ marginBottom: space.sm }}>
                        <T variant="bodyStrong">{getExercise(key)?.name ?? key}</T>
                        <T variant="small">
                          {(a.sets ?? []).filter((s) => s.exerciseKey === key).map((s) => `${s.isWarmup ? 'W ' : ''}${s.holdSec ? `${s.holdSec}s` : `${s.reps}${s.weightKg ? ` × ${formatWeight(s.weightKg, units.weight)}` : ''}`}`).join('   ·   ')}
                        </T>
                      </View>
                    ))}
                  </Card>
                </Section>
              ) : null}

              {a.xpEntries.length > 0 ? (
                <Section title="Experience">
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
                <Section title="Experience">
                  <Card>
                    {/* No ledger entry: say why instead of a bare 0 (A5). */}
                    <T variant="small">{explainActivityXp({ typeKey: a.typeKey, status: a.status as 'accepted' | 'flagged' | 'rejected' | 'duplicate' }).reason}</T>
                  </Card>
                </Section>
              )}

              {a.assessments.length > 0 ? (
                <Section title="Evidence this produced">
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
                    <T variant="tiny" style={{ marginTop: space.sm }}>Training evidence counts for less than a standardized test of the same quality. Scores are game scores, not clinical measurements.</T>
                  </Card>
                </Section>
              ) : null}

              {a.records.some((r) => r.isRecord) ? (
                <Section title="Personal records">
                  <Card>{a.records.filter((r) => r.isRecord).map((r) => <Row key={r.id} style={{ paddingVertical: space.xs }}><Icon name="bolt" size={18} color={colors.gold} /><T variant="body" style={{ flex: 1 }}>{r.label}</T><T variant="bodyStrong">{formatAssessmentValue(r.value, r.unit, units)}</T></Row>)}</Card>
                </Section>
              ) : null}

              <View style={{ marginTop: space.xl, gap: space.sm }}>
                {remove.error ? <Notice tone="danger">{errorMessage(remove.error)}</Notice> : null}
                <Button label={a.source === 'manual' ? 'Edit' : 'Add a note'} icon="edit" variant="secondary" onPress={() => router.push({ pathname: '/log/[type]', params: { type: a.typeKey, id: a.id } })} />
                {confirming ? (
                  <Card accent={colors.danger}>
                    <T variant="heading">Delete this activity?</T>
                    <T variant="small" style={{ marginTop: space.xs }}>Its XP, the evidence it produced and any quest progress it gave are recalculated as if it had never been logged. This is recorded in your calculation history.</T>
                    <Row style={{ marginTop: space.md }}>
                      <Button label="Keep it" variant="ghost" onPress={() => setConfirming(false)} style={{ flex: 1 }} />
                      <Button label="Delete" variant="danger" loading={remove.isPending} onPress={() => remove.mutate(a.id, { onSuccess: () => router.back(), onQueued: () => router.back() })} style={{ flex: 1 }} />
                    </Row>
                  </Card>
                ) : (
                  <Button label="Delete" icon="trash" variant="ghost" onPress={() => setConfirming(true)} />
                )}
              </View>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
