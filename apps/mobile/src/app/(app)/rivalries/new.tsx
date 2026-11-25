import { DISCIPLINES, RIVALRY_LIMITS, RIVALRY_METRICS, type RivalryMetric } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { api, errorMessage } from '@/api/client';
import { useApiMutation, useFriends, useMe, usePlayer, usePlayerSearch, useRivalries } from '@/api/hooks';
import type { PlayerCard, RivalryView } from '@/api/types';
import { PlayerRow } from '@/components/game';
import { Button, Card, Chip, Field, Icon, Notice, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const DURATIONS = [7, 14, 28, 56];

/** The server's list, so metrics added on the server appear without an app update. The built-in list covers loading and offline. */
function useRivalryMetrics() {
  const query = useQuery({ queryKey: ['rivalry-metrics'], queryFn: () => api<{ metrics: typeof RIVALRY_METRICS; limits: typeof RIVALRY_LIMITS }>('/rivalries/metrics'), staleTime: 60 * 60 * 1000 });
  return { metrics: query.data?.metrics?.length ? query.data.metrics : RIVALRY_METRICS, limits: query.data?.limits ?? RIVALRY_LIMITS };
}

export default function NewRivalry() {
  // A rematch arrives with the last rivalry's settings.
  const params = useLocalSearchParams<{ opponentId?: string; metric?: string; days?: string; disciplineKey?: string }>();
  const preset = usePlayer(params.opponentId);
  const friends = useFriends();
  const me = useMe();
  const board = useRivalries();
  const [q, setQ] = useState('');
  const search = usePlayerSearch(q);
  const [picked, setPicked] = useState<PlayerCard | null>(null);
  const { metrics, limits } = useRivalryMetrics();
  // Constancy is the easiest measure to explain, so it is the default for a first challenge.
  const [metric, setMetric] = useState<RivalryMetric>(() => (RIVALRY_METRICS.some((m) => m.key === params.metric) ? (params.metric as RivalryMetric) : 'active_days'));
  const [disciplineKey, setDisciplineKey] = useState<string | null>(params.disciplineKey ?? null);
  const [days, setDays] = useState(() => {
    const n = Number(params.days);
    return Number.isInteger(n) && n >= RIVALRY_LIMITS.minDays && n <= RIVALRY_LIMITS.maxDays ? n : 14;
  });
  const [message, setMessage] = useState('');
  const create = useApiMutation<Record<string, unknown>, RivalryView>((body) => ({ path: '/rivalries', method: 'POST', body }));

  const opponent = picked ?? preset.data?.player ?? null;
  // The chosen rival's own disciplines (when they share their journey with you), to suggest common ground.
  const rivalProfile = usePlayer(picked?.userId);
  const rivalDisciplines = ((picked ? rivalProfile.data : preset.data)?.publicSummary?.activity?.disciplines ?? []).map((d) => d.key);
  const candidates = q.trim().length >= 2 ? (search.data?.players ?? []) : (friends.data?.friends.map((f) => f.player) ?? []);
  const myDisciplines = me.data?.disciplines.map((d) => d.disciplineKey) ?? [];
  const shared = myDisciplines.filter((k) => rivalDisciplines.includes(k));
  const disciplineOrder = [...shared, ...myDisciplines, ...rivalDisciplines, ...DISCIPLINES.map((d) => d.key)].filter((k, i, all) => all.indexOf(k) === i);
  const needsDiscipline = metric === 'discipline_minutes';
  const chosen = metrics.find((m) => m.key === metric);
  const full = !!board.data && board.data.slots.used >= board.data.slots.max;
  const durations = [...new Set([...DURATIONS, days])].filter((d) => d >= limits.minDays && d <= limits.maxDays).sort((a, b) => a - b);

  return (
    <Screen
      title="Challenge a rival"
      back
      footer={
        <Button
          label={opponent ? `Challenge ${opponent.name}` : 'Choose a rival'}
          loading={create.isPending}
          disabled={full || !opponent || (needsDiscipline && !disciplineKey)}
          onPress={() => create.mutate({ opponentId: opponent!.userId, metric, disciplineKey: needsDiscipline ? disciplineKey : undefined, durationDays: days, message: message.trim() || undefined }, { onSuccess: (r) => router.replace(`/rivalries/${r.id}`) })}
        />
      }>
      {full ? <Notice tone="warning" title="No free slot">{`You already have ${board.data!.slots.max} rivalries running. Finish one to start another.`}</Notice> : null}
      {create.error ? <View style={{ marginTop: full ? space.sm : 0 }}><Notice tone="danger">{errorMessage(create.error)}</Notice></View> : null}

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
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {metrics.map((m) => <Chip key={m.key} label={m.name} selected={metric === m.key} onPress={() => setMetric(m.key)} />)}
        </View>
        {chosen ? <T variant="small" style={{ marginTop: space.sm }}>{chosen.description}</T> : null}
        {needsDiscipline ? (
          <>
            <T variant="label" style={{ marginTop: space.md, marginBottom: space.sm }}>Discipline</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {disciplineOrder.map((k) => <Chip key={k} label={DISCIPLINES.find((d) => d.key === k)?.name ?? k} icon={shared.includes(k) ? 'users' : undefined} selected={disciplineKey === k} onPress={() => setDisciplineKey(k)} />)}
            </View>
            {shared.length > 0 ? <T variant="tiny" style={{ marginTop: space.sm }}>Marked disciplines are ones you both train.</T> : null}
          </>
        ) : null}
      </Section>

      <Section title="Length">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {durations.map((d) => <Chip key={d} label={`${d} days`} selected={days === d} onPress={() => setDays(d)} />)}
        </View>
        <T variant="tiny" style={{ marginTop: space.sm }}>It begins the day after your rival accepts.</T>
      </Section>

      <Section title="A word (optional)">
        <Field label="Message" value={message} onChangeText={setMessage} maxLength={200} placeholder={trMaybe('To the first ridge?')} />
      </Section>
    </Screen>
  );
}
