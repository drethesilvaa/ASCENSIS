import { getActivityType, getDiscipline } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useCoachCheckIns, useCoachClientActivities, useCoachClientProfile, useCoachProgressPhotos, useCommentOnCheckIn, useUpdateCoachClientProfile, type CoachCheckIn, type CoachClientProfile } from '@/api/community';
import { PaidGate } from '@/components/billing/PaidGate';
import { activityIcon, Async, Button, Card, EmptyState, Field, Icon, ListItem, Notice, Pill, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { formatDate, formatDuration } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { colors, space } from '@/theme';

type Tab = 'summary' | 'sessions' | 'checkins' | 'photos';

const ATTENTION: Record<string, string> = {
  no_activity_7d: 'No sessions for 7 days',
  missed_workouts: 'Overdue workouts',
  no_check_in: 'Missed check-in',
  low_wellbeing: 'Low wellbeing',
  payment_overdue: 'Payment overdue',
};
const STATUS: Record<CoachClientProfile['profile']['status'], string> = { active: 'Active', paused: 'Paused', ended: 'Ended' };
const WORKOUT_STATUS: Record<string, string> = { assigned: 'Not done yet', done: 'Done', skipped: 'Skipped' };

/** One athlete, for their verified coach: notes, results, and whatever the athlete chose to share. */
function ClientProfileScreen() {
  const { clientId, name } = useLocalSearchParams<{ clientId: string; name?: string }>();
  const profile = useCoachClientProfile(clientId);
  const [tab, setTab] = useState<Tab>('summary');
  return (
    <Screen title={profile.data?.athlete.profile?.displayName ?? (name || 'Athlete')} back refreshing={profile.isRefetching} onRefresh={() => void profile.refetch()}>
      <Async query={profile}>
        {(data) => (
          <>
            <Card style={{ marginBottom: space.md }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="small" style={{ flex: 1 }}>{data.relationship.disciplineKeys.map((key) => tr(getDiscipline(key)?.name ?? key)).join(' · ')}</T>
                <Pill label={STATUS[data.profile.status]} color={data.profile.status === 'active' ? colors.success : colors.warning} />
              </Row>
              {data.needsAttention.length > 0 ? (
                <Row gap={space.xs} style={{ flexWrap: 'wrap', marginTop: space.sm }}>
                  {data.needsAttention.map((item) => <Pill key={item} label={ATTENTION[item] ?? item} color={colors.warning} />)}
                </Row>
              ) : null}
            </Card>
            <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'summary', label: 'Summary' }, { value: 'sessions', label: 'Sessions' }, { value: 'checkins', label: 'Check-ins' }, { value: 'photos', label: 'Photos' }]} />
            {tab === 'summary' ? <Summary key={data.athlete.id} data={data} /> : null}
            {tab === 'sessions' ? <Sessions clientId={data.athlete.id} shared={data.sessionAccess} /> : null}
            {tab === 'checkins' ? <CheckIns clientId={data.athlete.id} /> : null}
            {tab === 'photos' ? <Photos clientId={data.athlete.id} /> : null}
          </>
        )}
      </Async>
    </Screen>
  );
}

function Summary({ data }: { data: CoachClientProfile }) {
  const athleteId = data.athlete.id;
  const name = data.athlete.profile?.displayName ?? '';
  const update = useUpdateCoachClientProfile(athleteId);
  const [notes, setNotes] = useState(data.profile.privateNotes);
  const [goals, setGoals] = useState(data.profile.goals);
  return (
    <>
      {data.relationship.disciplineKeys.map((disciplineKey) => {
        const discipline = getDiscipline(disciplineKey);
        return (
          <Section key={disciplineKey} title={discipline?.name ?? disciplineKey}>
            <Row>
              <Button label="Record a result" icon="trophy" small onPress={() => router.push({ pathname: '/coaching/result', params: { athleteId, disciplineKey, name } })} style={{ flex: 1 }} />
              {discipline?.milestoneLadder ? <Button label="Record a promotion" icon="crest" variant="secondary" small onPress={() => router.push({ pathname: '/coaching/promote', params: { athleteId, disciplineKey, name } })} style={{ flex: 1 }} /> : null}
            </Row>
          </Section>
        );
      })}
      <Section title="Workouts you sent">
        {data.workouts.length === 0 ? <T variant="small">No workouts sent yet.</T> : (
          <Card style={{ paddingVertical: space.xs }}>
            {data.workouts.slice(0, 5).map((w) => (
              <ListItem key={w.id} icon="bolt" title={w.name} detail={[tr(WORKOUT_STATUS[w.status] ?? w.status), ...(w.dueOn ? [formatDate(w.dueOn, false)] : [])].join(' · ')} onPress={() => router.push(`/coaching/sent/${w.id}`)} />
            ))}
          </Card>
        )}
        <Row style={{ marginTop: space.sm }}>
          <Button label="Send a workout" icon="bolt" variant="secondary" small onPress={() => router.push({ pathname: '/coaching/workout', params: { athleteIds: athleteId } })} style={{ flex: 1 }} />
          <Button label="Send food guidance" icon="leaf" variant="secondary" small onPress={() => router.push({ pathname: '/coaching/meal-plan', params: { athleteIds: athleteId } })} style={{ flex: 1 }} />
        </Row>
      </Section>
      <Section title="Goals and notes">
        <Field label="Goals" value={goals} onChangeText={setGoals} multiline maxLength={1000} hint="Included in the athlete’s data export." />
        <Field label="Private notes" value={notes} onChangeText={setNotes} multiline maxLength={5000} hint="Only you see these." />
        {update.error ? <Notice tone="danger">{errorMessage(update.error)}</Notice> : null}
        <Button label="Save changes" loading={update.isPending} disabled={notes === data.profile.privateNotes && goals === data.profile.goals} onPress={() => update.mutate({ privateNotes: notes, goals })} />
      </Section>
    </>
  );
}

/** Read only, and only while the athlete shares them. */
function Sessions({ clientId, shared }: { clientId: string; shared: boolean }) {
  const sessions = useCoachClientActivities(clientId, shared);
  if (!shared) return <EmptyState icon="lock" title="Sessions not shared" body="The athlete has not shared their sessions with you." />;
  return (
    <Section title="Sessions">
      <Async query={sessions}>
        {({ items }) => items.length === 0 ? <EmptyState icon="run" title="No sessions yet" body="Sessions appear here as the athlete logs them." /> : (
          <Card style={{ paddingVertical: space.xs }}>
            {items.map((a) => {
              const distance = typeof a.metrics?.distanceKm === 'number' ? ` · ${a.metrics.distanceKm.toFixed(1)} km` : '';
              return (
                <Row key={a.id} align="flex-start" style={{ paddingVertical: space.sm }}>
                  <Icon name={activityIcon(a.typeKey)} size={19} color={colors.textMuted} />
                  <View style={{ flex: 1 }}>
                    <T variant="bodyStrong">{getActivityType(a.typeKey)?.name ?? a.typeKey}</T>
                    <T variant="tiny">{`${formatDate(a.startedAt)} · ${formatDuration(a.durationSec)}${distance}`}</T>
                    {a.notes ? <T variant="small" style={{ marginTop: 2 }}>{a.notes}</T> : null}
                  </View>
                  {a.status === 'flagged' ? <Pill label="Held" color={colors.warning} /> : null}
                </Row>
              );
            })}
          </Card>
        )}
      </Async>
    </Section>
  );
}

function CheckIns({ clientId }: { clientId: string }) {
  const checkIns = useCoachCheckIns(clientId);
  return (
    <Section title="Latest check-ins">
      <Async query={checkIns}>
        {({ items }) => items.length === 0
          ? <EmptyState icon="heart" title="No check-ins yet" body="They appear here when the athlete sends one." />
          : <>{items.map((item) => <CheckInCard key={item.id} item={item} />)}</>}
      </Async>
    </Section>
  );
}

function CheckInCard({ item }: { item: CoachCheckIn }) {
  const comment = useCommentOnCheckIn();
  const [reply, setReply] = useState('');
  const scores = [['Energy', item.energy], ['Sleep', item.sleep], ['Muscle soreness', item.soreness], ['Stress', item.stress], ['Followed the plan', item.adherence]] as const;
  return (
    <Card style={{ marginBottom: space.sm }}>
      <T variant="bodyStrong">{`Week of ${formatDate(item.weekStart, false)}`}</T>
      <T variant="small" style={{ marginTop: space.xs }}>{scores.filter(([, value]) => value !== null).map(([label, value]) => `${tr(label)} ${value}/5`).join(' · ')}</T>
      {item.bodyweightKg ? <T variant="small" style={{ marginTop: space.xs }}>{`${tr('Weight')}: ${item.bodyweightKg} kg`}</T> : null}
      {item.win ? <T variant="small" style={{ marginTop: space.xs }}>{`${tr('A win this week')}: ${item.win}`}</T> : null}
      {item.struggle ? <T variant="small" style={{ marginTop: space.xs }}>{`${tr('What was hardest?')} ${item.struggle}`}</T> : null}
      {item.note ? <T variant="small" style={{ marginTop: space.xs }}>{item.note}</T> : null}
      {item.comments?.map((c) => <T key={c.id} variant="small" color={colors.textMuted} style={{ marginTop: space.xs }}>{`${tr('You')}: ${c.body}`}</T>)}
      <View style={{ marginTop: space.md }}>
        <Field label="Reply" value={reply} onChangeText={setReply} multiline maxLength={1000} />
        {comment.error ? <Notice tone="danger">{errorMessage(comment.error)}</Notice> : null}
        <Button label="Send reply" variant="secondary" small loading={comment.isPending} disabled={!reply.trim()} onPress={() => comment.mutate({ id: item.id, body: reply.trim() }, { onSuccess: () => setReply('') })} />
      </View>
    </Card>
  );
}

function Photos({ clientId }: { clientId: string }) {
  const photos = useCoachProgressPhotos(clientId);
  return (
    <Section title="Photos shared with you">
      <Async query={photos}>
        {(items) => items.length === 0 ? <EmptyState icon="eye" title="No photos shared" body="The athlete chooses which progress photos you can see." /> : (
          <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
            {items.map((photo) => (
              <View key={photo.id} style={{ width: '47%' }}>
                <Image source={{ uri: photo.imageData ? `data:${photo.mimeType};base64,${photo.imageData}` : undefined }} style={{ width: '100%', aspectRatio: 0.75, borderRadius: 12, backgroundColor: colors.surfaceSunken }} />
                <T variant="tiny" center>{formatDate(photo.takenOn, false)}</T>
              </View>
            ))}
          </Row>
        )}
      </Async>
    </Section>
  );
}

export default function ClientProfile() {
  return <PaidGate feature="coach"><ClientProfileScreen /></PaidGate>;
}
