import { getRace, RACES, REATTUNE_COOLDOWN_DAYS, type RaceDef, type RequirementCheck } from '@ascensis/engine';
import { friendInviteText, shareText } from '@/lib/share';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useCharacterHistory, useHeroes, useInvite, useOverview } from '@/api/hooks';
import type { Overview } from '@/api/types';
import { ProgressionBadge } from '@/components/art/ProgressionBadge';
import { Async, Button, Card, Icon, IconButton, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { formatDate, formatNumber } from '@/lib/format';
import { trMaybe } from '@/lib/i18n';
import { colors, radius, space } from '@/theme';
import { copy, isReality } from '@/edition';
import { ProGate, useHasPro } from '@/components/billing/ProPaywall';

const STAGE = copy.stages;
const DAY_MS = 86_400_000;

type Status = 'current' | 'ready' | 'next' | 'locked' | 'held' | 'earlier';
interface Step {
  race: RaceDef;
  status: Status;
  requirements: RequirementCheck[];
  met: number;
  /** Re-attuning to a profile on the same stage, which has a cooldown. */
  reattune: boolean;
  heldAt: string | null;
}

/**
 * The athlete profiles: where you are on the path, every profile you can
 * reach and exactly what each one takes, and the profiles you have held.
 */
export default function Evolution() {
  const overview = useOverview();
  const history = useCharacterHistory();
  // The whole tree, later profiles and your history are Pro; where you are, what you qualify for and the next steps stay free.
  const hasPro = useHasPro();
  const heroes = useHeroes();
  const invite = useInvite();
  const evolve = useApiMutation<string>((raceKey) => ({ path: '/character/evolve', method: 'POST', body: { raceKey } }));
  const [confirm, setConfirm] = useState<string | null>(null);

  return (
    <Screen title={copy.evolutionTitle} subtitle={copy.evolutionSubtitle} back refreshing={overview.isRefetching} onRefresh={() => { void overview.refetch(); void history.refetch(); }} glow={getRace(overview.data?.character.raceKey ?? 'human')?.palette.glow}>
      <Async query={overview}>
        {(o) => {
          const current = getRace(o.character.raceKey) ?? RACES[0]!;
          const held = new Map<string, string>([['human', history.data?.createdAt ?? o.character.createdAt]]);
          for (const e of history.data?.evolutions ?? []) if (!held.has(e.toRaceKey)) held.set(e.toRaceKey, e.createdAt);
          const steps = buildSteps(o, current, held);
          const cooldown = cooldownDays(o.character.lastEvolvedAt);
          const closest = steps.find((s) => s.status === 'ready') ?? steps.find((s) => s.status === 'next');
          const ready = steps.filter((s) => s.status === 'ready');
          const next = steps.filter((s) => s.status === 'next');
          const later = steps.filter((s) => s.status === 'locked');
          const behind = steps.filter((s) => s.status === 'held' || s.status === 'earlier');
          const benchmarks = (raceKey: string) => (heroes.data?.heroes ?? []).filter((h) => h.raceKey === raceKey);
          const share = () => {
            const line = `I'm a ${current.name} on Ascensis. ${current.tagline}`;
            void shareText('evolution', invite.data ? `${line}\n\n${friendInviteText(invite.data)}` : line);
          };

          const card = (s: Step) => (
            <StepCard
              key={s.race.key}
              step={s}
              current={current}
              cooldown={s.reattune ? cooldown : 0}
              confirming={confirm === s.race.key}
              pending={evolve.isPending}
              benchmarks={benchmarks(s.race.key)}
              onAsk={() => setConfirm(s.race.key)}
              onCancel={() => setConfirm(null)}
              onConfirm={() => evolve.mutate(s.race.key, { onSettled: () => setConfirm(null) })}
            />
          );

          return (
            <>
              <Card accent={current.palette.primary} style={{ alignItems: 'center' }} label={trMaybe(`Your athlete profile: ${current.name}`)}>
                <View style={{ position: 'absolute', top: space.sm, right: space.sm }}>
                  <IconButton name="share" label="Share your athlete profile" onPress={share} />
                </View>
                <ProgressionBadge kind="profile" badgeKey={current.key} size={132} label={current.name} />
                <T variant="label" color={current.palette.primary} style={{ marginTop: space.sm }}>{current.aspect}</T>
                <T variant="title" center>{current.name}</T>
                <T variant="tiny" center>{`You are here · since ${formatDate(held.get(current.key) ?? o.character.createdAt, false)}`}</T>
                <T variant="lore" center style={{ marginTop: space.sm }}>{current.lore}</T>
                {closest ? (
                  <View style={{ alignSelf: 'stretch', marginTop: space.md }}>
                    <Row style={{ justifyContent: 'space-between', marginBottom: space.xs }}>
                      <T variant="small" numberOfLines={1} style={{ flex: 1 }}>{closest.status === 'ready' ? `You qualify for ${closest.race.name}` : `Closest: ${closest.race.name}`}</T>
                      <T variant="small">{closest.met}/{closest.requirements.length}</T>
                    </Row>
                    <ProgressBar value={closest.met} max={Math.max(1, closest.requirements.length)} color={closest.race.palette.primary} height={6} />
                  </View>
                ) : null}
                <T variant="tiny" center style={{ marginTop: space.md }}>A profile changes your badge and colour. Your XP, rank, attributes and history stay exactly as they are.</T>
              </Card>

              {hasPro ? <ProfileTree steps={steps} current={current} /> : null}

              {evolve.error ? <View style={{ marginTop: space.md }}><Notice tone="danger">{errorMessage(evolve.error)}</Notice></View> : null}

              {ready.length ? <Section title="You qualify">{ready.map(card)}</Section> : null}
              {next.length ? <Section title="Your next steps">{next.map(card)}</Section> : null}
              {hasPro && later.length ? <Section title="Further along">{later.map(card)}</Section> : null}
              {hasPro && behind.length ? <Section title="Behind you">{behind.map(card)}</Section> : null}
              {hasPro ? null : <ProGate>{null}</ProGate>}

              {hasPro ? (
              <Section title={isReality ? 'Your profile history' : 'Forms you have held'}>
                <Card style={{ paddingVertical: space.sm }}>
                  <HistoryRow raceKey="human" date={history.data?.createdAt ?? o.character.createdAt} />
                  {(history.data?.evolutions ?? []).map((e) => (
                    <HistoryRow key={e.id} raceKey={e.toRaceKey} fallback={e.to} date={e.createdAt} switched={e.reattunement} />
                  ))}
                </Card>
                <T variant="tiny" center style={{ marginTop: space.sm }}>Nothing here is ever erased.</T>
              </Section>
              ) : null}
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

function cooldownDays(lastEvolvedAt: string | null): number {
  if (!lastEvolvedAt) return 0;
  const days = (Date.now() - new Date(lastEvolvedAt).getTime()) / DAY_MS;
  return Math.max(0, Math.ceil(REATTUNE_COOLDOWN_DAYS - days));
}

/** Every profile except the starting one, with where it stands for this athlete. */
function buildSteps(o: Overview, current: RaceDef, held: Map<string, string>): Step[] {
  // Older snapshots only carry the reachable options; they gain the full path on the next recalculation.
  const path = new Map((o.evolutionPath?.length ? o.evolutionPath : o.evolutions.map((e) => ({ ...e, reachable: true }))).map((p) => [p.raceKey, p]));
  const rank: Record<Status, number> = { ready: 0, next: 1, locked: 2, held: 3, earlier: 4, current: 5 };
  return RACES.filter((r) => r.stage > 0 && r.key !== current.key)
    .map((race): Step => {
      const p = path.get(race.key);
      const requirements = p?.requirements ?? [];
      const met = requirements.filter((r) => r.met).length;
      const heldAt = held.get(race.key) ?? null;
      let status: Status;
      if (p?.reachable) status = p.eligible ? 'ready' : 'next';
      else if (race.stage < current.stage) status = heldAt ? 'held' : 'earlier';
      else if (race.stage === current.stage && heldAt) status = 'held';
      else status = 'locked';
      return { race, status, requirements, met, reattune: race.stage === current.stage, heldAt };
    })
    .sort((a, b) => rank[a.status] - rank[b.status]
      || (b.requirements.length ? b.met / b.requirements.length : 0) - (a.requirements.length ? a.met / a.requirements.length : 0)
      || a.race.stage - b.race.stage);
}

function StepCard({ step, current, cooldown, confirming, pending, benchmarks, onAsk, onCancel, onConfirm }: {
  step: Step; current: RaceDef; cooldown: number; confirming: boolean; pending: boolean;
  benchmarks: { key: string; name: string }[];
  onAsk: () => void; onCancel: () => void; onConfirm: () => void;
}) {
  const { race, status, requirements, met, reattune } = step;
  const behind = status === 'held' || status === 'earlier';
  const pill = status === 'ready' ? { label: 'You qualify', color: colors.success, icon: 'check' as const }
    : status === 'held' ? { label: step.heldAt ? `Held · ${formatDate(step.heldAt, false)}` : 'Held', color: colors.success, icon: 'check' as const }
      : status === 'earlier' ? { label: 'Earlier stage', color: colors.textMuted, icon: undefined }
        : status === 'locked' ? { label: STAGE[race.stage] ?? '', color: colors.textMuted, icon: 'lock' as const }
          : { label: `${met} of ${requirements.length}`, color: race.palette.primary, icon: undefined };

  return (
    <Card style={{ marginBottom: space.md }} accent={status === 'ready' ? race.palette.primary : undefined}>
      <Row align="flex-start" gap={space.md}>
        <View style={{ opacity: status === 'locked' || status === 'earlier' ? 0.4 : 1 }}>
          <ProgressionBadge kind="profile" badgeKey={race.key} size={56} label={race.name} />
        </View>
        <View style={{ flex: 1 }}>
          <T variant="heading" color={race.palette.primary}>{race.name}</T>
          <T variant="small">{race.tagline}</T>
          <Row gap={space.xs} style={{ marginTop: space.xs, flexWrap: 'wrap' }}>
            <Pill label={race.aspect} color={race.palette.primary} />
            <Pill label={pill.label} color={pill.color} icon={pill.icon} />
          </Row>
        </View>
      </Row>

      {behind ? null : (
        <>
          <T variant="small" style={{ marginTop: space.sm }}>{race.lore}</T>
          {requirements.length ? (
            <>
              <ProgressBar value={met} max={requirements.length} color={race.palette.primary} height={4} />
              <View style={{ marginTop: space.sm }}>
                {requirements.map((r) => <RequirementRow key={r.key} requirement={r} />)}
              </View>
            </>
          ) : null}
          {status === 'locked' ? (
            <Row gap={space.xs} style={{ marginTop: space.sm }}>
              <Icon name="lock" size={14} color={colors.textMuted} />
              <T variant="tiny" style={{ flex: 1 }}>{`Reached from ${race.from.length > 2 ? 'any sport profile' : race.from.map((f) => getRace(f)?.name).join(' or ')}.`}</T>
            </Row>
          ) : null}
          {benchmarks.length ? (
            <Row gap={space.xs} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
              <T variant="tiny">Compare with:</T>
              {benchmarks.map((h) => (
                <Pressable key={h.key} accessibilityRole="button" accessibilityLabel={trMaybe(`Open the ${h.name} benchmark`)} hitSlop={8} onPress={() => router.push(`/heroes/${h.key}`)}>
                  <T variant="tiny" color={colors.gold}>{h.name}</T>
                </Pressable>
              ))}
            </Row>
          ) : null}
        </>
      )}

      {status === 'ready' ? (
        confirming ? (
          <View style={{ marginTop: space.md }}>
            <T variant="small">{reattune ? copy.reattuneConfirm(race.name, current.name, REATTUNE_COOLDOWN_DAYS) : copy.becomeConfirm(race.name, current.name)}</T>
            <Row style={{ marginTop: space.sm }}>
              <Button label="Not yet" variant="ghost" onPress={onCancel} style={{ flex: 1 }} />
              <Button label={reattune ? copy.reattune : copy.evolve} loading={pending} onPress={onConfirm} style={{ flex: 1 }} />
            </Row>
          </View>
        ) : cooldown > 0 ? (
          <Row gap={space.xs} style={{ marginTop: space.md }}>
            <Icon name="clock" size={16} color={colors.textMuted} />
            <T variant="small" style={{ flex: 1 }}>{`You can switch again in ${cooldown} ${cooldown === 1 ? 'day' : 'days'}.`}</T>
          </Row>
        ) : (
          <Button label={reattune ? copy.reattuneAction(race.name) : copy.becomeAction(race.name)} icon="flame" onPress={onAsk} style={{ marginTop: space.md }} />
        )
      ) : null}
    </Card>
  );
}

/** Plain words for each requirement, what it means, and where to work on it. */
function describe(r: RequirementCheck): { label: string; hint?: string; route?: string } {
  const attribute = r.key.startsWith('attribute:') ? r.key.slice('attribute:'.length) : null;
  const route = attribute ? `/attributes/${attribute}`
    : r.key === 'core_attributes' ? '/attributes'
      : r.key === 'level' ? '/progress-log'
        : r.key === 'mastery' ? '/log'
          : r.key === 'rank' || r.key === 'specialization_power' || r.key === 'lifestyle' ? '/power'
            : undefined;
  if (!isReality) return { label: r.label, route };
  if (attribute) {
    const replaced = r.label.includes('in place of');
    const name = r.label.replace(/ \(peak.*\)$/, '');
    return { label: replaced ? `${name}, best score (stands in for ${attribute})` : `${name}, best score`, hint: 'Your best result so far. Test it to raise it.', route };
  }
  switch (r.key) {
    case 'level': return { label: 'Level', hint: 'Goes up with the XP you earn from training.', route };
    case 'rank': return { label: 'Rank', hint: 'Goes up with your tested power.', route };
    case 'core_attributes': {
      const score = /(\d+)\+/.exec(r.label)?.[1];
      return { label: score ? `Attributes scoring ${score}+` : r.label, hint: 'How many of your physical attributes have reached this score.', route };
    }
    case 'specialization_power': return { label: 'Sport power', hint: 'Your power in your strongest sport.', route };
    case 'mastery': return { label: 'Practice hours in one sport', hint: 'Hours logged in the sport you practise most.', route };
    case 'lifestyle': return { label: 'Lifestyle score', hint: 'Sleep, recovery and daily habits.', route };
    default: return { label: r.label, route };
  }
}

function RequirementRow({ requirement: r }: { requirement: RequirementCheck }) {
  const d = describe(r);
  const value = `${typeof r.current === 'number' ? formatNumber(r.current) : r.current} / ${typeof r.required === 'number' ? formatNumber(r.required) : r.required}`;
  const body = (
    <Row gap={space.sm} align="flex-start" style={{ paddingVertical: space.xs }}>
      <Icon name={r.met ? 'check' : 'lock'} size={16} color={r.met ? colors.success : colors.textMuted} />
      <View style={{ flex: 1 }}>
        <T variant="small" color={colors.text}>{d.label}</T>
        {d.hint && !r.met ? <T variant="tiny">{d.hint}</T> : null}
      </View>
      <T variant="small" color={r.met ? colors.success : colors.text}>{value}</T>
      {d.route ? <Icon name="chevronRight" size={14} color={colors.textMuted} /> : null}
    </Row>
  );
  if (!d.route) return body;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={trMaybe(`${d.label}: ${value}${r.met ? ', met' : ''}`)} onPress={() => router.push(d.route as never)} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      {body}
    </Pressable>
  );
}

/** The whole path at a glance: one row per stage, with your place on it. */
function ProfileTree({ steps, current }: { steps: Step[]; current: RaceDef }) {
  const status = new Map<string, Status>(steps.map((s) => [s.race.key, s.status]));
  status.set(current.key, 'current');
  if (current.key !== 'human') status.set('human', 'held');
  const ring: Record<Status, string> = { current: colors.gold, ready: colors.success, held: colors.success, next: colors.line, locked: colors.line, earlier: colors.line };
  return (
    <Card style={{ marginTop: space.md }} label="Profile path">
      <T variant="label" style={{ marginBottom: space.sm }}>The path</T>
      {[0, 1, 2, 3].map((stage) => {
        const races = RACES.filter((r) => r.stage === stage);
        return (
          <View key={stage}>
            {stage > 0 ? <View style={{ alignSelf: 'center', width: 2, height: space.sm, backgroundColor: colors.line, marginVertical: 2 }} /> : null}
            <T variant="tiny" center>{STAGE[stage]}</T>
            <Row gap={space.sm} style={{ justifyContent: 'center', marginTop: 2 }}>
              {races.map((r) => {
                const s = status.get(r.key) ?? 'locked';
                const dim = s === 'locked' || s === 'earlier' || s === 'next';
                return (
                  <View
                    key={r.key}
                    accessible
                    accessibilityLabel={trMaybe(`${r.name}: ${s === 'current' ? 'your profile' : s === 'ready' ? 'you qualify' : s === 'held' ? 'held' : 'not yet'}`)}
                    style={{ padding: 2, borderRadius: radius.lg, borderWidth: 2, borderColor: ring[s] }}>
                    <View style={{ opacity: dim ? 0.4 : 1 }}>
                      <ProgressionBadge kind="profile" badgeKey={r.key} size={s === 'current' ? 44 : 36} label={r.name} />
                    </View>
                  </View>
                );
              })}
            </Row>
          </View>
        );
      })}
      <Row gap={space.md} style={{ justifyContent: 'center', marginTop: space.md, flexWrap: 'wrap' }}>
        <Legend color={colors.gold} label="You" />
        <Legend color={colors.success} label="Done or ready" />
        <Legend color={colors.line} label="Not yet" />
      </Row>
    </Card>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <Row gap={space.xs}>
      <View style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: color }} />
      <T variant="tiny">{label}</T>
    </Row>
  );
}

function HistoryRow({ raceKey, fallback, date, switched }: { raceKey: string; fallback?: string; date: string; switched?: boolean }) {
  const race = getRace(raceKey);
  const name = race?.name ?? fallback ?? raceKey;
  return (
    <Row gap={space.md} style={{ paddingVertical: space.sm }}>
      <ProgressionBadge kind="profile" badgeKey={raceKey} size={32} label={name} />
      <T variant="body" style={{ flex: 1 }}>{`${name}${switched ? copy.reattunedTag : ''}`}</T>
      <T variant="tiny">{formatDate(date, false)}</T>
    </Row>
  );
}
