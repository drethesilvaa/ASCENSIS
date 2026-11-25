import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, Share, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useRivalry } from '@/api/hooks';
import type { RivalryDetail as Detail } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { Stat } from '@/components/game';
import { formatRivalryScore, leadLine, RaceChart, RIVAL_COLORS, rivalryStatusColor, rivalryStatusLabel, TugBar } from '@/components/game/Rivalry';
import { Async, Button, Card, Icon, Notice, Pill, Row, Screen, T } from '@/components/ui';
import { formatDate, formatTime } from '@/lib/format';
import { tr, trMaybe } from '@/lib/i18n';
import { colors, space } from '@/theme';

/** Open the challenge form with the same rival, measure and length. */
export function rematch(r: Detail) {
  router.push({ pathname: '/rivalries/new', params: { opponentId: r.rivalId, metric: r.metric, days: String(r.durationDays), ...(r.disciplineKey ? { disciplineKey: r.disciplineKey } : {}) } });
}

export default function RivalryDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const rivalry = useRivalry(id);
  const respond = useApiMutation<'accept' | 'decline' | 'cancel'>((action) => ({ path: `/rivalries/${id}/${action}`, method: 'POST' }));
  const cheer = useApiMutation<void>(() => ({ path: `/rivalries/${id}/cheer`, method: 'POST' }));
  const [rulesOpen, setRulesOpen] = useState(false);

  return (
    <Screen title="Rivalry" back refreshing={rivalry.isRefetching} onRefresh={() => void rivalry.refetch()}>
      <Async query={rivalry}>
        {(r) => {
          const rivalName = r.rival?.name ?? 'Your rival';
          const score = (v: number) => formatRivalryScore(r, v);
          const scored = (r.status === 'active' && !r.notStarted) || r.status === 'completed';
          const live = r.status === 'active' && !r.notStarted && !r.settling;
          const lead = leadLine(r);
          const level = r.myScore === r.rivalScore;
          const today = r.daily.length > 0 ? r.daily[r.daily.length - 1]! : null;
          const yesterday = r.daily.length > 1 ? r.daily[r.daily.length - 2]! : null;
          const gained = (key: 'me' | 'rival') => (today ? today[key] - (yesterday?.[key] ?? 0) : 0);
          const record = r.headToHead.won + r.headToHead.lost + r.headToHead.drawn;

          const confirmDecline = () => Alert.alert('Decline this challenge?', 'This cannot be undone. You can always challenge them yourself later.', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Decline', style: 'destructive', onPress: () => respond.mutate('decline', { onSuccess: () => router.back() }) },
          ]);
          const confirmWithdraw = () => Alert.alert('Withdraw your challenge?', `${rivalName} will no longer be able to accept it.`, [
            { text: 'Keep it', style: 'cancel' },
            { text: 'Withdraw', style: 'destructive', onPress: () => respond.mutate('cancel', { onSuccess: () => router.back() }) },
          ]);
          const share = () => {
            const line = r.outcome === 'won'
              ? `I finished ahead of ${rivalName} in a ${r.durationDays}-day ${r.metricName} rivalry on Ascensis: ${score(r.myScore)} to ${score(r.rivalScore)}.`
              : r.outcome === 'draw'
                ? `${rivalName} and I finished level in a ${r.durationDays}-day ${r.metricName} rivalry on Ascensis.`
                : `${rivalName} edged me in a ${r.durationDays}-day ${r.metricName} rivalry on Ascensis. Rematch is on.`;
            void Share.share({ message: tr(line) });
          };

          return (
            <>
              {/* The contest at a glance: who, the score, the gap, how long is left. */}
              <Card>
                <Row align="flex-start">
                  <Side name={r.me?.name ?? 'You'} avatar={r.me} value={scored ? score(r.myScore) : '—'} color={RIVAL_COLORS.me} highlight={scored && (r.myScore > r.rivalScore || level)} />
                  <T variant="label" style={{ marginTop: 34 }}>vs</T>
                  <Side name={rivalName} avatar={r.rival} value={scored ? score(r.rivalScore) : '—'} color={RIVAL_COLORS.rival} highlight={scored && (r.rivalScore > r.myScore || level)} onPress={r.rival ? () => router.push(`/players/${r.rivalId}`) : undefined} />
                </Row>
                {scored ? (
                  <View style={{ marginTop: space.lg }}>
                    <TugBar me={r.myScore} rival={r.rivalScore} />
                    {lead ? <T variant="body" center style={{ marginTop: space.sm }}>{lead}</T> : null}
                  </View>
                ) : null}
                <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <Pill label={r.metricName} color={colors.lume} icon="swords" />
                  {r.disciplineName ? <Pill label={r.disciplineName} color={colors.textMuted} /> : null}
                  <Pill label={rivalryStatusLabel(r, 'me')} color={rivalryStatusColor(r)} />
                </Row>
              </Card>

              {r.status === 'pending' && !r.iChallenged ? (
                <View style={{ marginTop: space.md }}>
                  {r.message ? <View style={{ marginBottom: space.md }}><Notice title={`${rivalName} wrote`}>{`“${r.message}”`}</Notice></View> : null}
                  {respond.error ? <View style={{ marginBottom: space.sm }}><Notice tone="danger">{errorMessage(respond.error)}</Notice></View> : null}
                  <Row>
                    <Button label="Decline" variant="ghost" disabled={respond.isPending} loading={respond.isPending && respond.variables === 'decline'} onPress={confirmDecline} style={{ flex: 1 }} />
                    <Button label="Accept challenge" disabled={respond.isPending} loading={respond.isPending && respond.variables === 'accept'} onPress={() => respond.mutate('accept')} style={{ flex: 1 }} />
                  </Row>
                  <T variant="tiny" center style={{ marginTop: space.sm }}>{`It begins the day after you accept and runs ${r.durationDays} days.`}</T>
                </View>
              ) : null}

              {r.status === 'pending' && r.iChallenged ? (
                <View style={{ marginTop: space.md }}>
                  {r.message ? <View style={{ marginBottom: space.md }}><Notice title="Your challenge">{`“${r.message}”`}</Notice></View> : null}
                  {respond.error ? <View style={{ marginBottom: space.sm }}><Notice tone="danger">{errorMessage(respond.error)}</Notice></View> : null}
                  <T variant="small" center>{`Waiting for ${rivalName} to answer.`}</T>
                  <Button label="Withdraw challenge" variant="ghost" small loading={respond.isPending} onPress={confirmWithdraw} style={{ marginTop: space.sm, alignSelf: 'center' }} />
                </View>
              ) : null}

              {r.status === 'active' && r.notStarted ? (
                <View style={{ marginTop: space.md }}><Notice title="Starts tomorrow">{`Day 1 of ${r.durationDays} begins tomorrow. Anything you log from then counts.`}</Notice></View>
              ) : null}

              {r.status === 'active' && r.settling ? (
                <View style={{ marginTop: space.md }}>
                  <Notice title="The last day is over">{r.settlesAt ? `The result is settled once that day has ended everywhere, around ${formatDate(r.settlesAt)} at ${formatTime(r.settlesAt)}. Late logs for the last day still count until then.` : 'The result is settled once that day has ended everywhere.'}</Notice>
                </View>
              ) : null}

              {/* Today, for both of you: the reason to open the screen every day. */}
              {live ? (
                <Card style={{ marginTop: space.md }}>
                  <T variant="label" style={{ marginBottom: space.sm }}>Today</T>
                  <Row>
                    <Stat label="You" value={gained('me') > 0 ? `+${score(gained('me'))}` : '—'} color={gained('me') > 0 ? RIVAL_COLORS.me : colors.textFaint} />
                    <Stat label={rivalName} value={gained('rival') > 0 ? `+${score(gained('rival'))}` : '—'} color={gained('rival') > 0 ? RIVAL_COLORS.rival : colors.textFaint} />
                  </Row>
                  {cheer.error ? <View style={{ marginTop: space.sm }}><Notice tone="danger">{errorMessage(cheer.error)}</Notice></View> : null}
                  <Button
                    label={r.cheeredToday || cheer.isSuccess ? 'Word sent today' : `Salute ${rivalName}`}
                    icon={r.cheeredToday || cheer.isSuccess ? 'check' : 'sparkle'}
                    variant="secondary"
                    small
                    disabled={r.cheeredToday || cheer.isSuccess}
                    loading={cheer.isPending}
                    onPress={() => cheer.mutate()}
                    style={{ marginTop: space.md }}
                  />
                </Card>
              ) : null}

              {scored && r.daily.length >= 2 ? (
                <Card style={{ marginTop: space.md }} label="Day by day">
                  <T variant="label" style={{ marginBottom: space.sm }}>Day by day</T>
                  <RaceChart rivalry={r} daily={r.daily} rivalName={rivalName} />
                </Card>
              ) : null}

              {r.status === 'completed' ? (
                <Card style={{ marginTop: space.md }} accent={r.outcome === 'won' ? colors.gold : undefined}>
                  <T variant="title" center color={r.outcome === 'won' ? colors.gold : colors.text}>{r.outcome === 'won' ? 'Victory' : r.outcome === 'draw' ? 'Level at the finish' : 'Not this time'}</T>
                  {r.xpEarned > 0 ? <T variant="numberSmall" center color={colors.gold} style={{ marginTop: space.xs }}>{`+${r.xpEarned} XP`}</T> : null}
                  {r.outcome === 'lost' ? <T variant="lore" center style={{ marginTop: space.sm }}>The ledger stays open. Ask for a rematch when you are ready.</T> : null}
                  <Row style={{ marginTop: space.md }}>
                    <Button label="Share" variant="ghost" icon="link" onPress={share} style={{ flex: 1 }} />
                    <Button label="Rematch" icon="refresh" onPress={() => rematch(r)} style={{ flex: 1 }} />
                  </Row>
                </Card>
              ) : null}

              {r.status === 'declined' || r.status === 'cancelled' ? (
                <Button label="Challenge again" icon="swords" variant="secondary" onPress={() => rematch(r)} style={{ marginTop: space.md }} />
              ) : null}

              {record > 0 ? (
                <Card style={{ marginTop: space.md }} onPress={r.rival ? () => router.push(`/players/${r.rivalId}`) : undefined} label={`Your record with ${rivalName}`}>
                  <T variant="label" center style={{ marginBottom: space.sm }}>{`Your record with ${rivalName}`}</T>
                  <Row>
                    <Stat label="Won" value={r.headToHead.won} color={colors.gold} />
                    <Stat label="Lost" value={r.headToHead.lost} />
                    <Stat label="Drawn" value={r.headToHead.drawn} />
                  </Row>
                </Card>
              ) : null}

              {r.message && r.status !== 'pending' ? <View style={{ marginTop: space.md }}><Notice title={r.iChallenged ? 'Your challenge' : `${rivalName} wrote`}>{`“${r.message}”`}</Notice></View> : null}
              {r.narrative ? <T variant="lore" center style={{ marginVertical: space.lg }}>{r.narrative}</T> : null}

              <Card style={{ marginTop: space.md }}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: rulesOpen }} onPress={() => setRulesOpen((v) => !v)}>
                  <Row>
                    <Icon name="info" size={16} color={colors.textMuted} />
                    <T variant="heading" style={{ flex: 1 }}>How it is scored</T>
                    <T variant="tiny">{rulesOpen ? 'Hide' : 'Show'}</T>
                  </Row>
                </Pressable>
                {rulesOpen ? (
                  <>
                    <T variant="small" style={{ marginTop: space.sm }}>{r.metricDescription}</T>
                    {r.startsOn && r.endsOn ? <T variant="tiny" style={{ marginTop: space.sm }}>{formatDate(r.startsOn, false)} → {formatDate(r.endsOn, false)} · {r.durationDays} days</T> : null}
                    <T variant="tiny" style={{ marginTop: space.sm }}>Scores are computed from each athlete&apos;s own accepted records. The result is settled once the last day has ended everywhere, so nobody loses the final hours of their day.</T>
                  </>
                ) : null}
              </Card>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

function Side({ name, avatar, value, color, highlight, onPress }: { name: string; avatar: Detail['me']; value: string; color: string; highlight: boolean; onPress?: () => void }) {
  const body = (
    <View style={{ alignItems: 'center' }}>
      {avatar ? <Avatar photoUrl={avatar.photoUrl} appearance={avatar.appearance} raceKey={avatar.raceKey} size={84} /> : null}
      <T variant="heading" center numberOfLines={1} style={{ marginTop: space.sm }}>{name}</T>
      <T variant="number" color={highlight ? color : colors.textMuted} style={{ fontSize: 30 }}>{value}</T>
    </View>
  );
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`${name}: ${value}`)} onPress={onPress} style={{ flex: 1 }}>{body}</Pressable> : <View style={{ flex: 1 }}>{body}</View>;
}
