import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useGuild, useGuildGoalOptions } from '@/api/hooks';
import { goalAmount } from '@/components/game/Guild';
import { Async, Button, Card, Icon, Notice, Pill, Row, Screen, T } from '@/components/ui';
import { colors, space } from '@/theme';

/** The leader picks the guild's two shared goals. If nobody has started this week's, they switch now; otherwise on Monday. */
export default function GuildGoals() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const guild = useGuild(id);
  const options = useGuildGoalOptions(id, guild.data?.myRole === 'leader');
  const save = useApiMutation<string[]>((goalKeys) => ({ path: `/guilds/${id}`, method: 'PATCH', body: { goalKeys } }));
  // Starts from the pair already set (next week's if one is pending) until the leader changes it.
  const [choice, setPicked] = useState<string[] | null>(null);
  const picked = choice ?? guild.data?.goals?.pending?.keys ?? guild.data?.goals?.current ?? [];
  const perWeek = options.data?.perWeek ?? 2;

  const toggle = (key: string) => setPicked(() => { const p = picked; return p.includes(key) ? p.filter((k) => k !== key) : p.length >= perWeek ? [...p.slice(1), key] : [...p, key]; });

  return (
    <Screen
      title="Shared goals"
      subtitle={`Pick ${perWeek}. Targets are sized for your guild's members.`}
      back
      footer={<Button label="Save goals" disabled={picked.length !== perWeek} loading={save.isPending} onPress={() => save.mutate(picked, { onSuccess: () => router.back() })} />}>
      {guild.data && guild.data.myRole !== 'leader' ? <Notice tone="warning">Only the guild leader chooses the goals.</Notice> : null}
      {save.error ? <Notice tone="danger">{errorMessage(save.error)}</Notice> : null}
      <Notice>If someone has already counted toward this week’s goals, your new pair starts next Monday so nobody’s progress is lost.</Notice>
      <View style={{ height: space.md }} />
      <Async query={options}>
        {(o) => (
          <>
            {o.options.map((g) => {
              const on = picked.includes(g.key);
              return (
                <Card key={g.key} onPress={() => toggle(g.key)} accent={on ? colors.gold : undefined} style={{ marginBottom: space.sm }} label={`${g.title}${on ? ', selected' : ''}`}>
                  <Row align="flex-start">
                    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? colors.gold : colors.lineStrong, backgroundColor: on ? colors.gold : 'transparent', alignItems: 'center', justifyContent: 'center', marginTop: 2 }}>
                      {on ? <Icon name="check" size={12} color={colors.textInverse} /> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <T variant="heading">{g.title}</T>
                      <T variant="small">{g.description}</T>
                      <T variant="tiny" color={colors.gold} style={{ marginTop: space.xs }}>Your guild’s target: {goalAmount(g.unit, g.target)}</T>
                    </View>
                    <Pill label={`${g.reward.xp} XP`} color={colors.gold} />
                  </Row>
                </Card>
              );
            })}
          </>
        )}
      </Async>
    </Screen>
  );
}
