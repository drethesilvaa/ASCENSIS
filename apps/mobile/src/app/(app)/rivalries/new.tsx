import { DISCIPLINES, RIVALRY_LIMITS, RIVALRY_METRICS, type RivalryMetric } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { api, errorMessage } from '@/api/client';
import { useApiMutation, useFriends, useMe, usePlayer, usePlayerSearch } from '@/api/hooks';
import type { PlayerCard, RivalryView } from '@/api/types';
import { PlayerRow } from '@/components/game';
import { Button, Card, Chip, Field, Icon, Notice, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const DURATIONS = [7, 14, 28];

/** The server's list, so metrics added on the server appear without an app update. The built-in list covers loading and offline. */
function useRivalryMetrics() {
  const query = useQuery({ queryKey: ['rivalry-metrics'], queryFn: () => api<{ metrics: typeof RIVALRY_METRICS; limits: typeof RIVALRY_LIMITS }>('/rivalries/metrics'), staleTime: 60 * 60 * 1000 });
  return { metrics: query.data?.metrics?.length ? query.data.metrics : RIVALRY_METRICS, limits: query.data?.limits ?? RIVALRY_LIMITS };
}

export default function NewRivalry() {
  const params = useLocalSearchParams<{ opponentId?: string }>();
  const preset = usePlayer(params.opponentId);
  const friends = useFriends();
  const me = useMe();
  const [q, setQ] = useState('');
  const search = usePlayerSearch(q);
  const [picked, setPicked] = useState<PlayerCard | null>(null);
  const [metric, setMetric] = useState<RivalryMetric>('ascent');
  const [disciplineKey, setDisciplineKey] = useState<string | null>(null);
  const [days, setDays] = useState(14);
  const [message, setMessage] = useState('');
  const { metrics, limits } = useRivalryMetrics();
  const create = useApiMutation<Record<string, unknown>, RivalryView>((body) => ({ path: '/rivalries', method: 'POST', body }));

  const opponent = picked ?? preset.data?.player ?? null;
  const candidates = q.trim().length >= 2 ? (search.data?.players ?? []) : (friends.data?.friends.map((f) => f.player) ?? []);
  const myDisciplines = me.data?.disciplines.map((d) => d.disciplineKey) ?? [];
  const needsDiscipline = metric === 'discipline_minutes';

  return (
    <Screen
      title="Challenge a rival"
      back
      footer={
        <Button
          label={opponent ? `Challenge ${opponent.name}` : 'Choose a rival'}
          loading={create.isPending}
          disabled={!opponent || (needsDiscipline && !disciplineKey)}
          onPress={() => create.mutate({ opponentId: opponent!.userId, metric, disciplineKey: needsDiscipline ? disciplineKey : undefined, durationDays: days, message: message.trim() || undefined }, { onSuccess: (r) => router.replace(`/rivalries/${r.id}`) })}
        />
      }>
      {create.error ? <Notice tone="danger">{errorMessage(create.error)}</Notice> : null}

      <Section title="Rival" style={{ marginTop: 0 }}>
        {opponent ? (
          <Card style={{ paddingVertical: space.xs }} accent={colors.goldDeep}>
            <PlayerRow player={opponent} onPress={() => setPicked(null)} right={params.opponentId && !picked ? undefined : <Icon name="close" size={16} color={colors.textFaint} />} />
          </Card>
        ) : (
          <>
            <Field label="Find a climber" value={q} onChangeText={setQ} placeholder={trMaybe('Character name')} autoCorrect={false} style={{ marginTop: space.md }} />
            {candidates.length > 0 ? (
              <Card style={{ paddingVertical: space.xs }}>{candidates.slice(0, 8).map((p) => <PlayerRow key={p.userId} player={p} onPress={() => setPicked(p)} right={<Icon name="plus" size={18} color={colors.gold} />} />)}</Card>
            ) : (
              <T variant="small" center>{q.trim().length >= 2 ? (search.isLoading ? 'Searching…' : 'Nobody by that name.') : 'Search by name, or add friends to see them here.'}</T>
            )}
          </>
        )}
      </Section>

      <Section title="Measure">
        {metrics.map((m) => (
          <Card key={m.key} onPress={() => setMetric(m.key)} accent={metric === m.key ? colors.gold : undefined} style={{ marginBottom: space.sm }}>
            <T variant="heading" color={metric === m.key ? colors.gold : colors.text}>{m.name}</T>
            <T variant="small">{m.description}</T>
          </Card>
        ))}
        {needsDiscipline ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm }}>
            {[...myDisciplines, ...DISCIPLINES.map((d) => d.key)].filter((k, i, all) => all.indexOf(k) === i).map((k) => <Chip key={k} label={DISCIPLINES.find((d) => d.key === k)?.name ?? k} selected={disciplineKey === k} onPress={() => setDisciplineKey(k)} />)}
          </View>
        ) : null}
      </Section>

      <Section title="Length">
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {DURATIONS.map((d) => <Chip key={d} label={`${d} days`} selected={days === d} onPress={() => setDays(d)} />)}
        </View>
        <T variant="tiny" style={{ marginTop: space.sm }}>Between {limits.minDays} and {limits.maxDays} days. It begins the day after your rival accepts.</T>
      </Section>

      <Section title="A word (optional)">
        <Field label="Message" value={message} onChangeText={setMessage} maxLength={200} placeholder={trMaybe('To the first ridge?')} />
      </Section>
    </Screen>
  );
}
