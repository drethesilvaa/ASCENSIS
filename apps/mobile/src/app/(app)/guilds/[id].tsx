import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useGuild, useMyGuilds } from '@/api/hooks';
import { Emblem } from '@/components/art/Crest';
import { PlayerRow } from '@/components/game';
import { Async, Button, Card, Field, IconButton, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { useAuth } from '@/stores/auth';
import { colors, space } from '@/theme';
import { copy } from '@/edition';

export default function GuildDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const guild = useGuild(id);
  const mine = useMyGuilds();
  const me = useAuth((s) => s.user);
  const [code, setCode] = useState('');
  const [leaving, setLeaving] = useState(false);
  const join = useApiMutation<void>(() => ({ path: `/guilds/${id}/join`, method: 'POST', body: { inviteCode: code.trim() || undefined } }));
  const leave = useApiMutation<void>(() => ({ path: `/guilds/${id}/leave`, method: 'POST' }));
  const setRole = useApiMutation<{ userId: string; role: string }>(({ userId, role }) => ({ path: `/guilds/${id}/members/${userId}/role`, method: 'POST', body: { role } }));
  const kick = useApiMutation<string>((userId) => ({ path: `/guilds/${id}/members/${userId}`, method: 'DELETE' }));
  const error = join.error ?? leave.error ?? setRole.error ?? kick.error;

  return (
    <Screen
      title="Guild"
      back
      right={guild.data?.myRole === 'leader' ? <IconButton name="edit" label="Edit guild" onPress={() => router.push({ pathname: '/guilds/edit', params: { id } })} /> : undefined}
      refreshing={guild.isRefetching}
      onRefresh={() => void guild.refetch()}>
      <Async query={guild}>
        {({ guild: g, myRole, members, quests }) => {
          if (!g) return null;
          const atLimit = !myRole && !!mine.data && mine.data.guilds.length >= mine.data.limit;
          return (
            <>
              <Card style={{ alignItems: 'center' }}>
                <Emblem sigil={g.emblem.sigil} color={g.emblem.color} size={84} />
                <T variant="title" center style={{ marginTop: space.sm }}>{g.name}</T>
                <T variant="label" color={colors.lume}>[{g.tag}] · #{g.position} {copy.inTheRealm}</T>
                {g.description ? <T variant="lore" center style={{ marginTop: space.sm }}>{g.description}</T> : null}
                <View style={{ alignSelf: 'stretch', marginTop: space.lg }}>
                  <Row style={{ justifyContent: 'space-between', marginBottom: space.xs }}><T variant="heading" color={colors.gold}>Level {g.level}</T><T variant="tiny">{formatNumber(g.xp)} / {formatNumber(g.nextLevelXp)} XP</T></Row>
                  <ProgressBar value={g.xp} max={g.nextLevelXp} color={colors.lume} />
                </View>
                {g.inviteCode ? (
                  <View style={{ marginTop: space.md, alignItems: 'center' }}>
                    <T variant="label">Invite code</T>
                    <T variant="numberSmall" color={colors.gold} selectable>{g.inviteCode}</T>
                  </View>
                ) : null}
              </Card>

              {error ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(error)}</Notice></View> : null}

              {!myRole ? (
                <View style={{ marginTop: space.md }}>
                  {atLimit ? (
                    <Notice>You are in {mine.data!.limit} guilds, the most at once. Leave one to join this guild.</Notice>
                  ) : (
                    <>
                      {!g.isOpen ? <Field label="Invite code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} hint="This guild is invitation-only. Ask a leader or officer." /> : null}
                      <Button label="Join guild" onPress={() => join.mutate()} loading={join.isPending} disabled={!g.isOpen && code.trim().length < 4} />
                    </>
                  )}
                </View>
              ) : null}

              {quests.length > 0 ? (
                <Section title="This week together">
                  {quests.map((q) => (
                    <Card key={q.key} style={{ marginBottom: space.sm }} accent={q.progress >= q.target ? colors.gold : undefined}>
                      <Row align="flex-start"><View style={{ flex: 1 }}><T variant="heading">{q.title}</T><T variant="small">{q.description}</T></View><Pill label={`${q.reward.xp} XP`} color={colors.gold} /></Row>
                      <View style={{ marginTop: space.md }}><ProgressBar value={q.progress} max={q.target} color={q.progress >= q.target ? colors.gold : colors.lume} /></View>
                      <T variant="tiny" style={{ marginTop: space.xs }}>{formatNumber(Math.round(q.progress))} / {formatNumber(q.target)}</T>
                    </Card>
                  ))}
                </Section>
              ) : null}

              <Section title={`Members · ${members.length} of ${g.memberLimit}`}>
                <Card style={{ paddingVertical: space.xs }}>
                  {members.map((m, i) => {
                    const isMe = m.player.userId === me?.id;
                    return (
                      <View key={m.player.userId}>
                        <PlayerRow
                          player={m.player}
                          position={i + 1}
                          highlight={isMe}
                          right={<View style={{ alignItems: 'flex-end' }}><T variant="bodyStrong" color={colors.gold}>{formatNumber(m.contributionXp)}</T><T variant="tiny">{m.role}</T></View>}
                        />
                        {myRole === 'leader' && !isMe ? (
                          <Row gap={space.sm} style={{ marginLeft: 44, marginBottom: space.sm, flexWrap: 'wrap' }}>
                            <Button small variant="ghost" label={m.role === 'officer' ? 'Make member' : 'Make officer'} onPress={() => setRole.mutate({ userId: m.player.userId, role: m.role === 'officer' ? 'member' : 'officer' })} />
                            <Button small variant="ghost" label="Hand over leadership" onPress={() => setRole.mutate({ userId: m.player.userId, role: 'leader' })} />
                            <Button small variant="ghost" label="Remove" onPress={() => kick.mutate(m.player.userId)} />
                          </Row>
                        ) : myRole === 'officer' && m.role === 'member' ? (
                          <Row style={{ marginLeft: 44, marginBottom: space.sm }}><Button small variant="ghost" label="Remove" onPress={() => kick.mutate(m.player.userId)} /></Row>
                        ) : null}
                      </View>
                    );
                  })}
                </Card>
                <T variant="tiny" center style={{ marginTop: space.sm }}>The number is XP each member has earned since joining. It stays with the guild if they leave.</T>
              </Section>

              {myRole ? (
                leaving ? (
                  <Card accent={colors.danger} style={{ marginTop: space.lg }}>
                    <T variant="heading">Leave {g.name}?</T>
                    <T variant="small" style={{ marginTop: space.xs }}>{myRole === 'leader' ? (members.length > 1 ? 'Leadership passes to the longest-serving officer or member.' : 'You are the last member — the guild will be dissolved.') : 'What you contributed stays with the guild.'}</T>
                    <Row style={{ marginTop: space.md }}>
                      <Button label="Stay" variant="ghost" onPress={() => setLeaving(false)} style={{ flex: 1 }} />
                      <Button label="Leave" variant="danger" loading={leave.isPending} onPress={() => leave.mutate(undefined, { onSuccess: () => router.replace('/guilds') })} style={{ flex: 1 }} />
                    </Row>
                  </Card>
                ) : (
                  <Button label="Leave guild" variant="ghost" onPress={() => setLeaving(true)} style={{ marginTop: space.lg }} />
                )
              ) : null}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}
