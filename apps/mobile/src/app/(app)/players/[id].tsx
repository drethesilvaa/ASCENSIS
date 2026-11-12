import { getRace } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, usePlayer } from '@/api/hooks';
import { RankBadge } from '@/components/art/Crest';
import { ProfilePhoto } from '@/components/art/Avatar';
import { EventPhoto, Stat } from '@/components/game';
import { Async, Button, Card, hasIcon, Icon, Notice, Pill, Row, Screen, Section, T } from '@/components/ui';
import { formatDate, formatDuration, formatNumber } from '@/lib/format';
import { colors, space } from '@/theme';

/** Another climber's public card: game identity only. */
export default function Player() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const player = usePlayer(id);
  const befriend = useApiMutation<void>(() => ({ path: '/friends/requests', method: 'POST', body: { userId: id } }));
  const unfriend = useApiMutation<void>(() => ({ path: `/friends/${id}`, method: 'DELETE' }));

  return (
    <Screen title="Climber" back refreshing={player.isRefetching} onRefresh={() => void player.refetch()} glow={getRace(player.data?.player.raceKey ?? 'human')?.palette.glow}>
      <Async query={player}>
        {({ player: p, isMe, friendship, headToHead, publicSummary }) => (
          <>
            <View style={{ alignItems: 'center' }}>
              <View style={{ width: 148, height: 148, borderRadius: 74, overflow: 'hidden', backgroundColor: colors.surfaceRaised, borderWidth: 4, borderColor: colors.surface }}>
                <ProfilePhoto photoUrl={p.photoUrl} width={148} height={148} label={`${p.name}'s profile photo`} />
              </View>
              <Row gap={space.sm} style={{ marginTop: space.sm, justifyContent: 'center' }}>
                <T variant="display" center style={{ flexShrink: 1 }}>{p.name}</T>
              </Row>
              {p.title ? <T variant="lore" center>{p.title}</T> : null}
              <Row gap={space.sm} style={{ marginTop: space.sm, flexWrap: 'wrap', justifyContent: 'center' }}>
                <Pill label={p.raceName} color={getRace(p.raceKey)?.palette.primary} icon="flame" />
                {p.className ? <Pill label={p.className} color={colors.textMuted} icon="sword" /> : null}
                {p.guild ? <Pill label={`${p.guild.name} [${p.guild.tag}]`} color={colors.lume} icon="banner" /> : null}
              </Row>
              <T variant="tiny" center style={{ marginTop: space.sm }}>
                {publicSummary?.friendSince ? `Friends since ${formatDate(publicSummary.friendSince, false)}` : publicSummary ? `Member since ${formatDate(publicSummary.memberSince, false)}` : 'Public character profile'}
              </T>
            </View>
            <Card style={{ marginTop: space.lg }}>
              <Row>
                <RankBadge rankKey={p.rankKey} size={64} />
                <View style={{ flex: 1 }}><T variant="heading" color={p.rankColor}>{p.rankName}</T><T variant="tiny">Level {p.level}</T></View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T variant="numberSmall">{p.overallPower !== null ? formatNumber(p.overallPower) : '—'}</T>
                  <T variant="label">Overall power</T>
                </View>
              </Row>
              {p.overallPower === null ? <T variant="tiny" style={{ marginTop: space.sm }}>Their rating is still provisional, so it is not shown.</T> : null}
            </Card>

            {publicSummary ? (
              <>
                {publicSummary.activity ? (
                  <Section title="The last 28 days" style={{ marginTop: space.lg }}>
                    <Card>
                      <Row>
                        <Stat label="Active days" value={publicSummary.activity.activeDays} hint="of 28" />
                        <Stat label="Sessions" value={publicSummary.activity.sessions} />
                        <Stat label="Training time" value={formatDuration(publicSummary.activity.trainingMinutes * 60)} />
                      </Row>
                    </Card>
                  </Section>
                ) : null}

                {publicSummary.activity && publicSummary.activity.disciplines.length > 0 ? (
                  <Section title="Training focus">
                    <Card>
                      <Row style={{ flexWrap: 'wrap' }}>
                        {publicSummary.activity.disciplines.map((discipline) => (
                          <Pill key={discipline.key} label={`${discipline.name}${discipline.sessions ? ` · ${discipline.sessions}` : ''}`} color={discipline.primary ? colors.gold : colors.textMuted} icon="sparkle" />
                        ))}
                      </Row>
                      <T variant="tiny" style={{ marginTop: space.sm }}>Session counts are shared in aggregate. Details, locations and health data stay private.</T>
                    </Card>
                  </Section>
                ) : null}

                {publicSummary.recognition && publicSummary.recognition.length > 0 ? (
                  <Section title="Recent recognition">
                    {publicSummary.recognition.map((item) => (
                      <Card key={`${item.kind}-${item.at}-${item.title}`} style={{ marginBottom: space.sm }}>
                        <Row align="flex-start">
                          <Icon name={hasIcon(item.icon) ? item.icon : item.kind === 'evolution' ? 'sparkle' : 'trophy'} color={item.kind === 'evolution' ? colors.lume : colors.gold} />
                          <View style={{ flex: 1 }}>
                            <T variant="heading">{item.title}</T>
                            <T variant="small">{item.detail}</T>
                            <T variant="tiny" style={{ marginTop: space.xs }}>{formatDate(item.at, false)}</T>
                          </View>
                        </Row>
                      </Card>
                    ))}
                  </Section>
                ) : null}

                {publicSummary.records && publicSummary.records.length > 0 ? (
                  <Section title="Selected records">
                    <Card>
                      {publicSummary.records.map((record, index) => (
                        <Row key={`${record.label}-${record.achievedAt}`} style={{ paddingVertical: space.sm, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: colors.line }}>
                          <Icon name="trophy" color={colors.gold} />
                          <View style={{ flex: 1 }}>
                            <T variant="heading">{record.label}</T>
                            <T variant="tiny">{formatDate(record.achievedAt, false)}</T>
                          </View>
                          <T variant="bodyStrong">{record.value} {record.unit}</T>
                        </Row>
                      ))}
                    </Card>
                  </Section>
                ) : null}

                {publicSummary.timeline && publicSummary.timeline.length > 0 ? (
                  <Section title="Journey">
                    <Card>
                      {publicSummary.timeline.map((event, index) => (
                        <Row key={`${event.kind}-${event.at}-${event.title}`} align="flex-start" style={{ paddingVertical: space.sm, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: colors.line }}>
                          <View style={{ width: 10, height: 10, borderRadius: 5, marginTop: 5, backgroundColor: event.kind === 'rank' ? colors.gold : colors.lume }} />
                          <View style={{ flex: 1 }}>
                            <T variant="heading">{event.title}</T>
                            <T variant="small">{event.detail}</T>
                            <T variant="tiny">{formatDate(event.at, false)}</T>
                          </View>
                        </Row>
                      ))}
                    </Card>
                  </Section>
                ) : null}

                {publicSummary.photos && publicSummary.photos.length > 0 ? (
                  <Section title="Event photos">
                    <Card>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                        {publicSummary.photos.map((photo) => (
                          <View key={photo.id} style={{ width: '31%', minWidth: 88 }}>
                            <EventPhoto photoId={photo.photoId} width={96} height={96} label={`Event photo from ${formatDate(photo.activity.startedAt, false)}`} />
                            <T variant="tiny" numberOfLines={1} style={{ marginTop: space.xs }}>{formatDate(photo.activity.startedAt, false)}</T>
                          </View>
                        ))}
                      </View>
                    </Card>
                  </Section>
                ) : null}
              </>
            ) : null}

            {!isMe ? (
              <>
                <Card style={{ marginTop: space.md }}>
                  <T variant="label" center style={{ marginBottom: space.sm }}>Your rivalries with {p.name}</T>
                  <Row><Stat label="Won" value={headToHead.won} color={colors.gold} /><Stat label="Lost" value={headToHead.lost} /><Stat label="Drawn" value={headToHead.drawn} /></Row>
                </Card>
                {publicSummary && publicSummary.mutualFriends > 0 ? <T variant="tiny" center style={{ marginTop: space.md }}>{publicSummary.mutualFriends} mutual {publicSummary.mutualFriends === 1 ? 'friend' : 'friends'}</T> : null}
                {(befriend.error ?? unfriend.error) ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(befriend.error ?? unfriend.error)}</Notice></View> : null}
                <View style={{ marginTop: space.lg, gap: space.sm }}>
                  <Button label="Challenge to a rivalry" icon="swords" onPress={() => router.push({ pathname: '/rivalries/new', params: { opponentId: p.userId } })} />
                  {friendship?.status === 'accepted' ? (
                    <Button label="Remove friend" variant="ghost" loading={unfriend.isPending} onPress={() => unfriend.mutate()} />
                  ) : friendship?.status === 'pending' ? (
                    friendship.outgoing ? <Button label="Friend request sent" variant="secondary" disabled onPress={() => undefined} /> : <Button label="Accept friend request" variant="secondary" loading={befriend.isPending} onPress={() => befriend.mutate()} />
                  ) : (
                    <Button label="Add friend" variant="secondary" icon="plus" loading={befriend.isPending} onPress={() => befriend.mutate()} />
                  )}
                  {p.guild ? <Button label={`Visit ${p.guild.name}`} variant="ghost" onPress={() => router.push(`/guilds/${p.guild!.id}`)} /> : null}
                </View>
              </>
            ) : null}
          </>
        )}
      </Async>
    </Screen>
  );
}
