import { DISCIPLINES, RIVALRY_LIMITS, RIVALRY_METRICS, type RivalryMetric } from '@ascensis/engine';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { api, errorMessage } from '@/api/client';
import { useApiMutation, useFriends, useMe, usePlayer, usePlayerSearch, useRivalries } from '@/api/hooks';
import type { PlayerCard, RivalryView } from '@/api/types';
import { Avatar } from '@/components/art/Avatar';
import { RIVALRY_HEADER } from '@/components/art/sportHeaders';
import { RIVAL_COLORS } from '@/components/game/Rivalry';
import { sessionKicker, SessionCard, SessionPage, SessionSection } from '@/components/session/SessionKit';
import { Button, Field, Icon, Notice, Row, Segmented, T, Text, type IconName } from '@/components/ui';
import { tr, trMaybe } from '@/lib/i18n';
import { colors, space } from '@/theme';

const DURATIONS = [7, 14, 28, 56];
const METRIC_ICONS: Record<string, IconName> = { ascent: 'mountain', active_days: 'flame', xp: 'bolt', discipline_minutes: 'clock' };
const firstName = (name: string) => name.split(' ')[0] || name;

/** The server's list, so metrics added on the server appear without an app update. The built-in list covers loading and offline. */
function useRivalryMetrics() {
  const query = useQuery({ queryKey: ['rivalry-metrics'], queryFn: () => api<{ metrics: typeof RIVALRY_METRICS; limits: typeof RIVALRY_LIMITS }>('/rivalries/metrics'), staleTime: 60 * 60 * 1000 });
  return { metrics: query.data?.metrics?.length ? query.data.metrics : RIVALRY_METRICS, limits: query.data?.limits ?? RIVALRY_LIMITS };
}

/**
 * Challenging a rival, in the rivalry screen's own look: the ridge-race header, then the
 * face-off with you in gold and an empty lume seat until a rival is picked. Below: who, the
 * measure as tiles, the length, and a word to send with it.
 */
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
  const [cleared, setCleared] = useState(false);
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

  const opponent = picked ?? (cleared ? null : preset.data?.player ?? null);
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
  const discipline = disciplineKey ? DISCIPLINES.find((d) => d.key === disciplineKey) : undefined;

  const blocker = full
    ? tr('You already have {max} rivalries running. Finish one to start another.', { max: board.data!.slots.max })
    : !opponent ? tr('Pick a rival.')
    : needsDiscipline && !disciplineKey ? tr('Choose a discipline.')
    : null;
  const clearRival = () => { setPicked(null); setCleared(true); };

  return (
    <SessionPage
      header={{
        typeKey: 'running',
        art: RIVALRY_HEADER,
        leading: 'back',
        title: opponent ? tr('You vs {name}', { name: firstName(opponent.name) }) : tr('Challenge a rival'),
        kicker: sessionKicker([tr('New rivalry'), chosen ? trMaybe(chosen.name) : null, needsDiscipline && discipline ? trMaybe(discipline.name) : null, tr('{count} days', { count: days })]),
        pill: opponent ? { label: tr('READY'), tone: colors.success } : { label: tr('PICK A RIVAL'), tone: colors.lume },
      }}
      footer={
        <View>
          {blocker ? <T variant="tiny" center color={colors.warning} style={{ marginBottom: space.sm }}>{blocker}</T> : null}
          {create.error ? <View style={{ marginBottom: space.sm }}><Notice tone="danger">{errorMessage(create.error)}</Notice></View> : null}
          <Button
            label={opponent ? tr('Challenge {name}', { name: firstName(opponent.name) }) : tr('Choose a rival')}
            icon="swords"
            loading={create.isPending}
            disabled={!!blocker}
            onPress={() => create.mutate({ opponentId: opponent!.userId, metric, disciplineKey: needsDiscipline ? disciplineKey : undefined, durationDays: days, message: message.trim() || undefined }, { onSuccess: (r) => router.replace(`/rivalries/${r.id}`) })}
          />
        </View>
      }>
      {full ? <Notice tone="warning" title={tr('No free slot')}>{tr('You already have {max} rivalries running. Finish one to start another.', { max: board.data!.slots.max })}</Notice> : null}

      {/* The face-off: you, the length, and your rival (or the empty seat). */}
      <View style={styles.face}>
        <View style={styles.side}>
          <View style={[styles.avatarRing, { borderColor: RIVAL_COLORS.me }]}>
            <Avatar photoUrl={me.data?.photoUrl} sex={me.data?.profile.sex ?? undefined} size={72} />
          </View>
          <T variant="body" center numberOfLines={1} style={styles.sideName}>{tr('You')}</T>
          <T variant="tiny" center color={RIVAL_COLORS.me}>{trMaybe(chosen?.name ?? '')}</T>
        </View>
        <View style={styles.ring} accessible accessibilityLabel={tr('Runs for {count} days', { count: days })}>
          <Svg width={RING} height={RING} style={StyleSheet.absoluteFill}>
            <Circle cx={RING / 2} cy={RING / 2} r={RING / 2 - 2} stroke={colors.lineStrong} strokeWidth={2} fill="none" strokeDasharray="3 7" />
          </Svg>
          <T variant="label" color={colors.textFaint} style={{ letterSpacing: 2.5, fontSize: 10 }}>{tr('RUNS FOR')}</T>
          <Text style={styles.ringValue}>{days}</Text>
          <T variant="tiny" color={colors.textMuted}>{tr('days')}</T>
        </View>
        {opponent ? (
          <Pressable accessibilityRole="button" accessibilityLabel={tr('{name}, change rival', { name: opponent.name })} onPress={clearRival} style={styles.side}>
            <View style={[styles.avatarRing, { borderColor: RIVAL_COLORS.rival }]}>
              <Avatar photoUrl={opponent.photoUrl} appearance={opponent.appearance} raceKey={opponent.raceKey} size={72} />
            </View>
            <T variant="body" center numberOfLines={1} style={styles.sideName}>{opponent.name}</T>
            <T variant="tiny" center color={RIVAL_COLORS.rival}>{tr('Change')}</T>
          </Pressable>
        ) : (
          <View style={styles.side}>
            <View style={[styles.avatarRing, styles.emptySeat]}>
              <Text style={styles.question}>?</Text>
            </View>
            <T variant="body" center numberOfLines={1} style={[styles.sideName, { color: colors.textMuted }]}>{tr('Your rival')}</T>
            <T variant="tiny" center color={RIVAL_COLORS.rival}>{tr('Pick below')}</T>
          </View>
        )}
      </View>

      {!opponent ? (
        <SessionSection label={tr('Rival')}>
          <Field label={tr('Find a climber')} value={q} onChangeText={setQ} placeholder={trMaybe('Character name')} autoCorrect={false} />
          {candidates.length > 0 ? (
            <SessionCard style={{ paddingVertical: space.xs }}>
              {candidates.slice(0, 8).map((p, i, all) => (
                <Pressable key={p.userId} accessibilityRole="button" accessibilityLabel={tr('Challenge {name}', { name: p.name })} onPress={() => { setPicked(p); setCleared(false); }} style={({ pressed }) => [styles.person, i < all.length - 1 ? styles.personLine : null, pressed ? { opacity: 0.7 } : null]}>
                  <Avatar photoUrl={p.photoUrl} appearance={p.appearance} raceKey={p.raceKey} size={36} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T variant="body" numberOfLines={1}>{p.name}</T>
                    <T variant="tiny" numberOfLines={1}>{tr('Level {level}', { level: p.level })}</T>
                  </View>
                  <View style={styles.add}><Icon name="swords" size={14} color={colors.lume} /></View>
                </Pressable>
              ))}
            </SessionCard>
          ) : (
            <T variant="small" center>{q.trim().length >= 2 ? (search.isLoading ? tr('Searching…') : tr('Nobody by that name.')) : tr('Search by name, or add friends to see them here.')}</T>
          )}
        </SessionSection>
      ) : null}

      <SessionSection label={tr('Measure')}>
        <View style={styles.tiles}>
          {metrics.map((m) => {
            const on = metric === m.key;
            return (
              <Pressable key={m.key} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => setMetric(m.key)} style={({ pressed }) => [styles.tile, on ? styles.tileOn : null, pressed ? { opacity: 0.7 } : null]}>
                <Icon name={METRIC_ICONS[m.key] ?? 'swords'} size={18} color={on ? colors.gold : colors.textMuted} />
                <T variant="small" color={on ? colors.text : colors.textMuted} numberOfLines={1} style={{ flex: 1 }}>{trMaybe(m.name)}</T>
              </Pressable>
            );
          })}
        </View>
        {chosen ? <T variant="small" style={{ marginTop: space.sm, paddingHorizontal: space.sm }}>{trMaybe(chosen.description)}</T> : null}
      </SessionSection>

      {needsDiscipline ? (
        <SessionSection label={tr('Discipline')} right={shared.length > 0 ? <Row gap={4}><Icon name="users" size={12} color={colors.lume} /><T variant="label" color={colors.textFaint}>{tr('YOU BOTH TRAIN')}</T></Row> : undefined}>
          <View style={styles.tiles}>
            {disciplineOrder.map((k) => {
              const on = disciplineKey === k;
              const both = shared.includes(k);
              return (
                <Pressable key={k} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityHint={both ? tr('You both train this') : undefined} onPress={() => setDisciplineKey(k)} style={({ pressed }) => [styles.tile, on ? styles.tileOn : null, pressed ? { opacity: 0.7 } : null]}>
                  {both ? <Icon name="users" size={16} color={on ? colors.gold : colors.lume} /> : null}
                  <T variant="small" color={on ? colors.text : colors.textMuted} numberOfLines={1} style={{ flex: 1 }}>{trMaybe(DISCIPLINES.find((d) => d.key === k)?.name ?? k)}</T>
                </Pressable>
              );
            })}
          </View>
        </SessionSection>
      ) : null}

      <SessionSection label={tr('Length')}>
        <Segmented<string> value={String(days)} onChange={(v) => setDays(Number(v))} options={durations.map((d) => ({ value: String(d), label: tr('{count} days', { count: d }) }))} />
        <T variant="tiny" style={{ marginTop: space.xs, paddingHorizontal: space.sm }}>{tr('It begins the day after your rival accepts.')}</T>
      </SessionSection>

      <SessionSection label={tr('A word (optional)')}>
        <Field label={tr('Message')} value={message} onChangeText={setMessage} maxLength={200} placeholder={trMaybe('To the first ridge?')} />
      </SessionSection>
    </SessionPage>
  );
}

const RING = 120;

const styles = StyleSheet.create({
  face: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  side: { flex: 1, minWidth: 0, alignItems: 'center' },
  sideName: { marginTop: space.sm, fontWeight: '500' },
  avatarRing: { width: 82, height: 82, borderRadius: 41, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  emptySeat: { borderColor: colors.lume, borderStyle: 'dashed', backgroundColor: colors.lumeSoft },
  question: { fontSize: 30, fontWeight: '300', color: colors.lume },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  ringValue: { fontSize: 38, lineHeight: 44, fontWeight: '300', letterSpacing: -1, color: colors.text, fontVariant: ['tabular-nums'] },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, minHeight: 52 },
  personLine: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  add: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: colors.lume, alignItems: 'center', justifyContent: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { width: '48.5%', flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 52, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
  tileOn: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
});
