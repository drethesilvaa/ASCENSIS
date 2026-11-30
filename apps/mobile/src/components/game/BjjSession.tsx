import { areaCounts, isEditableSource, bjjNeedsRolls, bjjSubmissionName, publicBjj, rollOutcome, sessionSubs, sessionTaps, type BjjMatchMethod, type BjjRollOutcome } from '@ascensis/engine';
import { router } from 'expo-router';
import { View } from 'react-native';
import { useBjjClass, useBjjTogether } from '@/api/bjj';
import type { ActivityDetail, PlayerCard } from '@/api/types';
import { ProfilePhoto } from '@/components/art/Avatar';
import { Button, Card, Dotted, Icon, Row, Section, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { colors, space } from '@/theme';
import { BjjBand, beltColour, CompetitionPodium, OUTCOME_COLOURS, RollStrip, SubmissionMap } from './Bjj';

const OUTCOME_LABEL: Record<BjjRollOutcome, string> = { win: 'Win', loss: 'Loss', even: 'Even' };
const METHOD_NAMES: Record<BjjMatchMethod, string> = { submission: 'Submission', points: 'Points', advantage: 'Advantage', decision: 'Decision', dq: 'DQ' };

/**
 * The BJJ part of your own session screen: the band, your rolls with
 * partners (yours to see), this session's body map, the class recap and how
 * often you have rolled with the friends in it.
 */
export function BjjSessionDetail({ activity: a }: { activity: ActivityDetail }) {
  const bjj = a.metrics?.bjj ?? null;
  const pub = publicBjj(bjj ?? {})!;
  const needsRolls = bjjNeedsRolls(a.typeKey, bjj);
  const rolls = bjj?.rolls ?? [];
  const matches = bjj?.competition?.matches ?? [];
  const areas = areaCounts(sessionSubs(bjj), sessionTaps(bjj));
  const hasAreas = Object.keys(areas.finish).length + Object.keys(areas.caught).length > 0;
  const friendIds = [...new Set([...rolls.flatMap((r) => (r.partnerUserId ? [r.partnerUserId] : [])), ...(a.taggedFriends ?? []).map((f) => f.player.userId), ...(a.taggedBy ? [a.taggedBy.userId] : [])])].slice(0, 3);
  const editRolls = () => router.push({ pathname: '/bjj/rolls/[id]', params: { id: a.id } });

  return (
    <Section title="Jiu-jitsu">
      <BjjBand gi={pub.gi} belt={pub.belt} />

      {needsRolls ? (
        <Card accent={colors.gold} style={{ marginTop: space.md }}>
          <Row align="flex-start">
            <Icon name="swords" color={colors.gold} />
            <View style={{ flex: 1 }}>
              <T variant="heading">Add your rolls?</T>
              <T variant="small" style={{ marginTop: space.xs }}>
                {isEditableSource(a.source) ? 'Who you rolled with and what you hit. It builds your game over time.' : 'Your watch logged the time, not the rolls. Add who you rolled with and what you hit.'}
              </T>
              <Button label="Add rolls" icon="plus" small onPress={editRolls} style={{ alignSelf: 'flex-start', marginTop: space.md }} />
            </View>
          </Row>
        </Card>
      ) : null}

      {pub.competition ? <View style={{ marginTop: space.md }}><CompetitionPodium competition={pub.competition} /></View> : null}

      {matches.length > 0 ? (
        <Card style={{ marginTop: space.md }}>
          {matches.map((m, i) => (
            <Row key={i} style={{ paddingVertical: space.xs }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: m.result === 'win' ? colors.success : colors.danger }} />
              <T variant="body" style={{ flex: 1 }}>Match {i + 1}</T>
              <T variant="small">{m.result === 'win' ? 'Win' : 'Loss'} · {METHOD_NAMES[m.method]}{m.technique ? ` · ${bjjSubmissionName(m.technique)}` : ''}</T>
            </Row>
          ))}
        </Card>
      ) : null}

      {bjj?.technique ? (
        <Card style={{ marginTop: space.md }}>
          <T variant="label">Technique of the day</T>
          <T variant="bodyStrong" style={{ marginTop: space.xs }}>{bjj.technique}</T>
        </Card>
      ) : null}

      {rolls.length > 0 ? (
        <Card style={{ marginTop: space.md }}>
          <Row style={{ marginBottom: space.sm }}>
            <T variant="label" style={{ flex: 1 }}>{rolls.length === 1 ? '1 roll' : `${rolls.length} rolls`}</T>
            <RollStrip strip={pub.strip} size={14} />
          </Row>
          {rolls.map((r, i) => {
            const outcome = rollOutcome(r);
            const detail = [...(r.subs ?? []).map((s) => `✓ ${tr(bjjSubmissionName(s))}`), ...(r.taps ?? []).map((s) => `✕ ${tr(bjjSubmissionName(s))}`), ...(r.points && !(r.subs?.length) ? [tr('Points')] : [])].join('   ');
            return (
              <Row key={i} align="flex-start" style={{ paddingVertical: space.xs, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
                <View style={{ width: 16, height: 16, marginTop: 3, borderRadius: 4, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: beltColour(r.partnerBelt) ?? colors.surfaceSunken }} />
                <View style={{ flex: 1 }}>
                  <T variant="bodyStrong" numberOfLines={1}>{r.partnerName || `Roll ${i + 1}`}</T>
                  {detail ? <T variant="small">{detail}</T> : null}
                </View>
                <T variant="tiny" color={OUTCOME_COLOURS[outcome]}>{OUTCOME_LABEL[outcome]}</T>
              </Row>
            );
          })}
          <T variant="tiny" style={{ marginTop: space.sm }}>Only you see partners and results. Friends see the counts.</T>
        </Card>
      ) : null}

      {hasAreas ? (
        <Card style={{ marginTop: space.md }}>
          <SubmissionMap areas={areas} width={100} initial={Object.keys(areas.finish).length ? 'finish' : 'caught'} />
        </Card>
      ) : null}

      <ClassRecap activityId={a.id} />
      {friendIds.map((id) => <TogetherLine key={id} userId={id} name={rolls.find((r) => r.partnerUserId === id)?.partnerName ?? a.taggedFriends?.find((f) => f.player.userId === id)?.player.name ?? a.taggedBy?.name ?? ''} />)}

      <Row gap={space.sm} style={{ marginTop: space.md }}>
        {!needsRolls ? <Button label="Edit rolls" icon="edit" variant="secondary" small onPress={editRolls} style={{ flex: 1 }} /> : null}
        <Button label="Your game" icon="crest" variant="secondary" small onPress={() => router.push('/bjj')} style={{ flex: 1 }} />
      </Row>
    </Section>
  );
}

function Faces({ players }: { players: PlayerCard[] }) {
  return (
    <Row gap={-8}>
      {players.slice(0, 6).map((p) => (
        <View key={p.userId} style={{ width: 30, height: 30, borderRadius: 15, overflow: 'hidden', borderWidth: 2, borderColor: colors.surface, backgroundColor: colors.surfaceRaised }}>
          <ProfilePhoto photoUrl={p.photoUrl} width={26} height={26} label={p.name} />
        </View>
      ))}
    </Row>
  );
}

/** Friends from your club who trained the same class. */
function ClassRecap({ activityId }: { activityId: string }) {
  const recap = useBjjClass(activityId).data?.recap;
  if (!recap) return null;
  const names = recap.attendees.map((x) => x.player.name);
  return (
    <Card style={{ marginTop: space.md }}>
      <T variant="label">Class at {recap.organisation.name}</T>
      <Row style={{ marginTop: space.sm }}>
        <Faces players={recap.attendees.map((x) => x.player)} />
        <T variant="small" style={{ flex: 1 }} numberOfLines={2}>
          {names.length === 1 ? `${names[0]} trained too` : names.length === 2 ? `${names[0]} and ${names[1]} trained too` : `${names[0]}, ${names[1]} and ${names.length - 2} more trained too`}
        </T>
      </Row>
      {recap.techniques.length ? <T variant="small" style={{ marginTop: space.sm }}>Worked on: {recap.techniques.join(' · ')}</T> : null}
      {recap.rolls ? <T variant="tiny" style={{ marginTop: space.xs }}>{recap.rolls} rolls logged in this class</T> : null}
      {recap.attendees.map((x) => (
        <Row key={x.activityId} style={{ paddingVertical: space.xs }}>
          <T variant="body" style={{ flex: 1 }} onPress={() => router.push(`/players/${x.player.userId}`)}>{x.player.name}</T>
          {x.session?.strip.length ? <RollStrip strip={x.session.strip} size={12} /> : <T variant="tiny">{x.session?.gi === 'nogi' ? 'No-gi' : 'Gi'}</T>}
        </Row>
      ))}
    </Card>
  );
}

/** "12 sessions together since 3 March": counts only. */
export function TogetherLine({ userId, name }: { userId: string; name: string }) {
  const together = useBjjTogether(userId).data;
  if (!together || together.sessions === 0) return null;
  return (
    <Row style={{ marginTop: space.sm }}>
      <Icon name="users" size={18} color={colors.lume} />
      <T variant="small" style={{ flex: 1 }}>
        <Dotted parts={[name, together.sessions === 1 ? '1 session together' : `${together.sessions} sessions together`, together.rolls ? (together.rolls === 1 ? '1 roll' : `${together.rolls} rolls`) : null, together.since ? `since ${formatDate(together.since, false)}` : null]} />
      </T>
    </Row>
  );
}
