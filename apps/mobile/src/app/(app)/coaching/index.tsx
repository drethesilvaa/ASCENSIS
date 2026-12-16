import { getDiscipline } from '@ascensis/engine';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useCoachClients, useCoaching, useGrantCoachAccess, useMyMealPlans, useRespondToCoach, useRevokeCoachAccess, type CoachRelationship } from '@/api/community';
import { useEntitlements } from '@/api/hooks';
import { addDays, useMyCoachPlans, useMyCoachWorkouts } from '@/api/coachWorkouts';
import { localToday } from '@/lib/challenges';
import { usePlansOnSale } from '@/components/billing/PaidGate';
import { KIND_ICON } from '@/components/coach/WorkoutView';
import { PlayerRow } from '@/components/game';
import { Async, Button, Card, EmptyState, Field, ListItem, Notice, Pill, Row, Screen, Section, Segmented, T, Toggle } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { colors, space } from '@/theme';
import { dialog } from '@/lib/dialog';

const STATUS: Record<string, { label: string; color: string }> = {
  pending: { label: 'Invited', color: colors.warning },
  accepted: { label: 'Waiting for verification', color: colors.lume },
  verified: { label: 'Verified', color: colors.success },
  declined: { label: 'Declined', color: colors.textFaint },
  rejected: { label: 'Not verified', color: colors.danger },
};
const statusOf = (r: CoachRelationship) => (r.expired ? { label: 'Expired', color: colors.textFaint } : STATUS[r.status] ?? { label: r.status, color: colors.textMuted });
const discipline = (key: string) => getDiscipline(key)?.name ?? key;

type Side = 'coaches' | 'athletes';

/** Things to act on first, then working relationships, then the ones still waiting or expired. */
const ORDER: Record<string, number> = { pending: 0, verified: 1, accepted: 2 };
const rank = (r: CoachRelationship, actionable: boolean) => (r.expired ? 9 : actionable && r.status === 'pending' ? -1 : ORDER[r.status] ?? 5);

const SUBTITLE: Record<Side, string> = {
  coaches: 'A verified coach can record your competition results. You choose whether they also see your sessions.',
  athletes: 'Athletes you coach. Once a relationship is verified, you can record their results and promotions.',
};

const STEPS: Record<Side, [string, string][]> = {
  coaches: [
    ['1. Your coach invites you', 'For one sport, from their own Ascensis account. You get a notification and an email.'],
    ['2. You accept', 'Ascensis then checks that the coach is real.'],
    ['3. Verified results', 'Your coach records your competition results. They count as verified once staff confirm them.'],
    ['4. Your sessions, if you want', 'Only if you turn it on, your coach can read your recent sessions. Turn it off at any time.'],
  ],
  athletes: [
    ['1. Invite', 'Invite an athlete you coach, for one sport. They get a notification and an email.'],
    ['2. They accept', 'Ascensis then verifies the relationship.'],
    ['3. Record results', 'Record their competition results and belt promotions. Staff confirm them before they count as verified.'],
    ['4. Sessions (optional)', 'If the athlete chooses, you can read their recent sessions.'],
  ],
};

/**
 * Coaching, both ways. Most people only have coaches, so they see just that. People who
 * coach (a Coach plan, or athletes already invited) switch between their coaches and their athletes.
 */
export default function Coaching() {
  const coaching = useCoaching();
  // Unlike useFeatureAccess, unknown means no: the coach side never flashes up for athletes.
  const hasCoachPlan = useEntitlements().data?.features.coach.active === true;
  const plansOnSale = usePlansOnSale();
  const rows = coaching.data ?? [];
  const myCoaches = rows.filter((r) => r.role === 'athlete' && r.status !== 'declined' && !r.expired).sort((a, b) => rank(a, true) - rank(b, true));
  const myAthletes = rows.filter((r) => r.role === 'coach' && r.status !== 'declined').sort((a, b) => rank(a, false) - rank(b, false));
  const invitations = myCoaches.filter((r) => r.status === 'pending').length;
  const coachMode = hasCoachPlan || myAthletes.length > 0;
  const fromCoach = useMyCoachWorkouts();
  const myPlans = useMyCoachPlans();
  const mealPlans = useMyMealPlans();
  const today = localToday();
  // Plan workouts show here from the day before; the rest of the plan lives on its own screen.
  const openWorkouts = (fromCoach.data?.open ?? []).filter((w) => !w.planId || (w.dueOn != null && w.dueOn <= addDays(today, 1)));
  const currentPlans = (myPlans.data ?? []).filter((p) => (p.endsOn ?? p.startsOn) >= today);
  const verifiedAthletes = myAthletes.filter((r) => r.status === 'verified').length;

  const [picked, setPicked] = useState<Side | null>(null);
  const [rosterQuery, setRosterQuery] = useState('');
  // Open where there is something to do: an invitation to answer, else the athletes they coach.
  const side: Side = !coachMode ? 'coaches' : picked ?? (invitations > 0 || (myAthletes.length === 0 && myCoaches.length > 0) ? 'coaches' : 'athletes');
  const coachClients = useCoachClients(side === 'athletes' && hasCoachPlan);

  return (
    <Screen
      title="Coaching"
      subtitle={SUBTITLE[side]}
      back
      refreshing={coaching.isRefetching}
      onRefresh={() => { void coaching.refetch(); if (hasCoachPlan) void coachClients.refetch(); }}
      footer={side === 'athletes' && (hasCoachPlan || plansOnSale) ? <Button label="Invite an athlete" icon={hasCoachPlan ? 'plus' : 'lock'} onPress={() => router.push('/coaching/invite')} /> : undefined}>
      <Async query={coaching}>
        {() => (
          <>
            {coachMode ? (
              <View style={{ marginBottom: space.md }}>
                <Segmented<Side>
                  options={[
                    { value: 'coaches', label: 'My coaches', dot: side !== 'coaches' && invitations > 0 },
                    { value: 'athletes', label: 'My athletes' },
                  ]}
                  value={side}
                  onChange={setPicked}
                />
              </View>
            ) : null}

            {side === 'coaches' && openWorkouts.length > 0 ? (
              <Section title="Workouts from your coach" style={{ marginTop: 0 }}>
                <Card style={{ paddingVertical: space.xs }}>
                  {openWorkouts.map((w) => (
                    <ListItem key={w.id} icon={KIND_ICON[w.kind]} title={w.name} detail={`${w.coach?.name ?? 'Your coach'}${w.dueOn ? ` · for ${formatDate(w.dueOn, false)}` : ''}${w.editedAt ? ' · updated' : ''}`} onPress={() => router.push(`/coach-workouts/${w.id}`)} />
                  ))}
                </Card>
              </Section>
            ) : null}
            {side === 'coaches' && currentPlans.length > 0 ? (
              <Section title="Plans from your coach" style={{ marginTop: openWorkouts.length ? undefined : 0 }}>
                <Card style={{ paddingVertical: space.xs }}>
                  {currentPlans.map((p) => (
                    <ListItem key={p.id} icon="scroll" title={p.name} detail={`${p.coach?.name ?? 'Your coach'} · ${p.counts.done} of ${p.counts.total} done`} onPress={() => router.push(`/coach-plans/${p.id}`)} />
                  ))}
                </Card>
              </Section>
            ) : null}
            {side === 'coaches' && mealPlans.data?.length ? <Card style={{ paddingVertical: space.xs, marginBottom: space.md }}><ListItem icon="leaf" title="Food guidance" detail={mealPlans.data?.[0]?.name} onPress={() => router.push('/meal-plan')} /></Card> : null}
            {side === 'coaches' && myCoaches.some((r) => r.status === 'verified') ? (
              <Card style={{ paddingVertical: space.xs, marginBottom: space.md }}>
                <ListItem icon="heart" title="Weekly check-in" detail="Tell your coach how the week went." onPress={() => router.push('/coaching/check-in')} />
                <ListItem icon="eye" title="Progress photos" detail="Private until you share them with a coach" onPress={() => router.push('/progress-photos')} />
              </Card>
            ) : null}
            {side === 'athletes' && hasCoachPlan && verifiedAthletes > 0 ? (
              <Card style={{ paddingVertical: space.xs, marginBottom: space.md }}>
                <ListItem icon="bolt" title="Send a workout or plan" detail="To one athlete, several or an organisation" onPress={() => router.push('/coaching/assign')} />
                <ListItem icon="share" title="Plans you sent" onPress={() => router.push('/coaching/plans')} />
                <ListItem icon="book" title="Your library" detail="Saved workouts and plans" onPress={() => router.push('/coaching/library')} />
                <ListItem icon="mountain" title="Athlete progress" detail="Completion, week by week" onPress={() => router.push('/coaching/progress')} />
              </Card>
            ) : null}

            {side === 'coaches' ? (
              myCoaches.length === 0 ? (
                <>
                  <EmptyState icon="ruler" title="No coaches yet" body="When a coach invites you from their Ascensis account, the invitation appears here and in your notifications." />
                  <HowItWorks side="coaches" />
                </>
              ) : myCoaches.map((r) => <CoachCard key={r.id} relationship={r} />)
            ) : myAthletes.length === 0 ? (
              <>
                <EmptyState icon="users" title="No athletes yet" body="Invite an athlete you coach. Once they accept and Ascensis verifies the relationship, you can record their competition results." />
                <HowItWorks side="athletes" />
              </>
            ) : (
              <>
                {myAthletes.filter((r) => r.status !== 'verified' || !hasCoachPlan).map((r) => <AthleteCard key={r.id} relationship={r} />)}
                {hasCoachPlan && verifiedAthletes > 0 ? <Async query={coachClients}>{(clients) => <CoachRoster clients={clients} query={rosterQuery} onQueryChange={setRosterQuery} />}</Async> : null}
              </>
            )}

            {!coachMode && plansOnSale ? (
              <Section title="Are you a coach?">
                <Card style={{ paddingVertical: space.xs }}>
                  <ListItem icon="ruler" title="Coach plan" detail="Invite your athletes and record their verified results" onPress={() => router.push('/plans')} />
                </Card>
              </Section>
            ) : null}
          </>
        )}
      </Async>
    </Screen>
  );
}

/** The steps, written for the side being looked at. Only while that side is empty. */
function HowItWorks({ side }: { side: Side }) {
  return (
    <Section title="How it works">
      <Card>
        {STEPS[side].map(([title, body]) => (
          <View key={title} style={{ paddingVertical: space.xs }}>
            <T variant="bodyStrong">{title}</T>
            <T variant="small">{body}</T>
          </View>
        ))}
      </Card>
    </Section>
  );
}

function CoachRoster({ clients, query, onQueryChange }: { clients: import('@/api/community').CoachClientSummary[]; query: string; onQueryChange: (value: string) => void }) {
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return clients
      .filter((client) => !needle || client.athleteName.toLocaleLowerCase().includes(needle))
      .sort((a, b) => Number(b.needsAttention.length > 0) - Number(a.needsAttention.length > 0) || a.athleteName.localeCompare(b.athleteName));
  }, [clients, query]);
  const attentionCount = clients.filter((client) => client.needsAttention.length > 0).length;

  return (
    <Section title={attentionCount ? `${attentionCount} to look at first` : 'Your athletes'} style={{ marginTop: space.sm }}>
      {clients.length > 6 ? <Field label="Search your athletes" placeholder="Athlete name" value={query} onChangeText={onQueryChange} autoCapitalize="words" returnKeyType="search" /> : null}
      {filtered.length === 0 ? <EmptyState icon="search" title="No athletes found" body="Try another name." /> : (
        <Card style={{ paddingVertical: space.xs }}>
          {filtered.map((client) => {
            const hasAttention = client.needsAttention.length > 0;
            return (
              <ListItem
                key={client.clientId}
                icon={hasAttention ? 'warning' : 'users'}
                color={hasAttention ? colors.warning : colors.textMuted}
                title={client.athleteName}
                detail={[...client.coach.disciplineKeys.map(discipline), tr(client.profile.status === 'paused' ? 'Paused' : client.profile.status === 'ended' ? 'Ended' : 'Active')].join(' · ')}
                right={hasAttention ? <Pill label={client.needsAttention.length === 1 ? '1 alert' : `${client.needsAttention.length} alerts`} color={colors.warning} /> : undefined}
                onPress={() => router.push({ pathname: '/coaching/[clientId]', params: { clientId: client.clientId, name: client.athleteName } })}
              />
            );
          })}
        </Card>
      )}
    </Section>
  );
}

function CoachCard({ relationship: r }: { relationship: CoachRelationship }) {
  const respond = useRespondToCoach();
  const grant = useGrantCoachAccess();
  const revoke = useRevokeCoachAccess();
  const status = statusOf(r);
  const name = r.coach?.name ?? 'Your coach';
  const error = respond.error ?? grant.error ?? revoke.error;
  return (
    <Card style={{ marginBottom: space.md }}>
      {r.coach ? <PlayerRow player={r.coach} onPress={() => router.push(`/players/${r.coachId}`)} /> : <T variant="bodyStrong">{name}</T>}
      <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
        <T variant="small">{`Coach for ${discipline(r.disciplineKey)}`}</T>
        <Pill label={status.label} color={status.color} />
      </Row>
      {r.note ? <T variant="small" style={{ marginTop: space.xs }}>{`“${r.note}”`}</T> : null}
      {error ? <Notice tone="danger">{errorMessage(error)}</Notice> : null}

      {r.status === 'pending' && !r.expired ? (
        <>
          <T variant="tiny" style={{ marginTop: space.sm }}>{`Accept only if ${name} really coaches you. Invitation expires ${r.expiresAt ? formatDate(r.expiresAt, false) : 'soon'}.`}</T>
          <Row style={{ marginTop: space.sm }}>
            <Button label="Decline" variant="ghost" small loading={respond.isPending} onPress={() => respond.mutate({ id: r.id, decision: 'decline' })} style={{ flex: 1 }} />
            <Button label="Accept" small loading={respond.isPending} onPress={() => respond.mutate({ id: r.id, decision: 'accept' })} style={{ flex: 1 }} />
          </Row>
        </>
      ) : null}
      {r.status === 'rejected' ? <T variant="tiny" style={{ marginTop: space.sm }}>Ascensis could not verify this coach.</T> : null}
      {r.status === 'accepted' ? <T variant="tiny" style={{ marginTop: space.sm }}>Ascensis is verifying this coach. You will be able to share your sessions once it is verified.</T> : null}
      {r.status === 'verified' ? (
        <Toggle
          label="Let them see my sessions"
          description="Your recent activities, with notes. Never your health data, photos or messages. Turn off at any time."
          value={r.sessionAccess}
          onChange={(on) => {
            if (on) {
              dialog.alert(`Share your sessions with ${name}?`, 'They will see your last 100 activities, including notes, until you turn this off.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Share', onPress: () => grant.mutate(r.coachId) },
              ]);
            } else revoke.mutate(r.coachId);
          }}
        />
      ) : null}
    </Card>
  );
}

function AthleteCard({ relationship: r }: { relationship: CoachRelationship }) {
  const status = statusOf(r);
  return (
    <Card style={{ marginBottom: space.md }}>
      {r.athlete ? <PlayerRow player={r.athlete} onPress={() => router.push(`/players/${r.athleteId}`)} /> : <T variant="bodyStrong">An athlete</T>}
      <Row style={{ justifyContent: 'space-between', marginTop: space.xs }}>
        <T variant="small">{discipline(r.disciplineKey)}</T>
        <Pill label={status.label} color={status.color} />
      </Row>
      {r.status === 'pending' && !r.expired ? <T variant="tiny" style={{ marginTop: space.sm }}>Waiting for the athlete to accept.</T> : null}
      {r.expired ? <T variant="tiny" style={{ marginTop: space.sm }}>This invitation expired. Invite them again if you still coach them.</T> : null}
      {r.status === 'accepted' ? <T variant="tiny" style={{ marginTop: space.sm }}>Accepted. Ascensis is verifying the relationship.</T> : null}
      {r.status === 'rejected' ? <T variant="tiny" style={{ marginTop: space.sm }}>{r.decisionNote ? `Ascensis could not verify this relationship: ${r.decisionNote}` : 'Ascensis could not verify this relationship. You can invite the athlete again.'}</T> : null}
      {r.status === 'verified' ? (
        <Row style={{ marginTop: space.sm }}>
          <Button label="Record a result" icon="trophy" small onPress={() => router.push({ pathname: '/coaching/result', params: { athleteId: r.athleteId, disciplineKey: r.disciplineKey, name: r.athlete?.name ?? '' } })} style={{ flex: 1 }} />
          <Button label="Sessions" variant="secondary" small disabled={!r.sessionAccess} onPress={() => router.push({ pathname: '/coaching/[clientId]', params: { clientId: r.athleteId, name: r.athlete?.name ?? '' } })} style={{ flex: 1 }} />
        </Row>
      ) : null}
      {r.status === 'verified' && !r.sessionAccess ? <T variant="tiny" style={{ marginTop: space.xs }}>The athlete has not shared their sessions with you.</T> : null}
      {r.status === 'verified' && getDiscipline(r.disciplineKey)?.milestoneLadder ? (
        <Button label="Record a promotion" icon="crest" variant="secondary" small onPress={() => router.push({ pathname: '/coaching/promote', params: { athleteId: r.athleteId, disciplineKey: r.disciplineKey, name: r.athlete?.name ?? '' } })} style={{ marginTop: space.sm }} />
      ) : null}
    </Card>
  );
}
