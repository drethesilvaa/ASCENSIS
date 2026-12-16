import { CLASSES, CORE_ATTRIBUTES, getClass, type ClassAffinity, type ClassDef } from '@ascensis/engine';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, Pressable, type ScrollViewInstance, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useCharacterHistory, useOverview } from '@/api/hooks';
import type { Overview } from '@/api/types';
import { ProgressionBadge } from '@/components/art/ProgressionBadge';
import { RadarChart } from '@/components/ui/Chart';
import { Async, Button, Card, Chip, Icon, Notice, Pill, ProgressBar, Row, Screen, Section, T } from '@/components/ui';
import { useCelebrations } from '@/stores/celebrations';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { classWords as w } from '@/lib/profileWords';
import { colors, space } from '@/theme';
import { catalogueHref, trackPromptTap } from '@/lib/assessmentLinks';
import { dialog } from '@/lib/dialog';
import { useHasPro } from '@/components/billing/ProPaywall';
import { showProLimit } from '@/lib/proLimit';

const CORE_KEYS = new Set(CORE_ATTRIBUTES.map((a) => a.key));

type Status =
  | { kind: 'current' }
  | { kind: 'unlocked' }
  | { kind: 'untested' }
  | { kind: 'needs'; attributeKeys: string[] }
  | { kind: 'points'; points: number }
  /** A free account gets this class without its path: only whether it's measured and the score. */
  | { kind: 'pro'; measured: boolean };

interface Entry {
  affinity: ClassAffinity;
  def: ClassDef;
  status: Status;
  /** 0–1: how close a locked class is to unlocking. */
  closeness: number;
}

/** Why a class is or is not unlocked, from the engine's own requirement (older snapshots fall back to the score alone). */
function statusOf(a: ClassAffinity, def: ClassDef, mine: boolean): Status {
  if (mine) return { kind: 'current' };
  if (a.unlocked) return { kind: 'unlocked' };
  const trimmed = a as { locked?: 'pro'; measured?: boolean };
  if (trimmed.locked === 'pro') return { kind: 'pro', measured: trimmed.measured ?? true };
  const req = a.requirement;
  const tested = a.drivers.filter((d) => d.assessed);
  if (req && tested.length === 0) return { kind: 'untested' };
  if (req && req.missingRequired.length > 0) return { kind: 'needs', attributeKeys: req.missingRequired };
  if (req && req.assessed < req.minAssessed) {
    // The heaviest untested drivers are the ones worth testing first.
    const untested = a.drivers.filter((d) => !d.assessed).sort((x, y) => y.weight - x.weight).map((d) => d.attributeKey);
    return { kind: 'needs', attributeKeys: untested.slice(0, req.minAssessed - req.assessed) };
  }
  return { kind: 'points', points: Math.max(1, Math.ceil((req?.unlockAffinity ?? def.unlockAffinity) - a.affinity)) };
}

function buildRows(o: Overview): Entry[] {
  const rows = o.classes.flatMap((affinity) => {
    // A class added on the server after this build shipped is skipped rather than crashing the screen.
    const def = getClass(affinity.classKey);
    if (!def) return [];
    const mine = o.character.classKey === def.key;
    const threshold = affinity.requirement?.unlockAffinity ?? affinity.unlockAffinity ?? def.unlockAffinity;
    return [{ affinity, def, status: statusOf(affinity, def, mine), closeness: threshold > 0 ? affinity.affinity / threshold : 0 }];
  });
  const rank = (s: Status) => (s.kind === 'current' ? 0 : s.kind === 'unlocked' ? 1 : 2);
  // Your type first, then the others you can switch to, then the rest by how close they are. Stable while numbers move a little.
  return rows.sort((a, b) => rank(a.status) - rank(b.status) || b.closeness - a.closeness || CLASSES.indexOf(a.def) - CLASSES.indexOf(b.def));
}

export default function Classes() {
  const overview = useOverview();
  const history = useCharacterHistory();
  // Every class's full path is Pro; your class, the next one and classes you've unlocked stay free.
  const hasPro = useHasPro();
  const [open, setOpen] = useState<string | null>(null);
  const choose = useApiMutation<string>((classKey) => ({ path: '/character/class', method: 'POST', body: { classKey } }));
  const scrollRef = useRef<ScrollViewInstance>(null);
  const celebrate = useCelebrations((s) => s.enqueue);

  const take = (def: ClassDef, switching: boolean) => {
    const run = () =>
      choose.mutate(def.key, {
        onSuccess: () => {
          if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
          // Back to the top, where the new type now sits, and a moment to mark it.
          setOpen(null);
          scrollRef.current?.scrollTo({ y: 0, animated: true });
          celebrate([{ type: 'class_chosen', payload: { classKey: def.key, name: def.name, tagline: def.tagline, color: def.color } }]);
        },
      });
    if (!switching) return run();
    dialog.alert(w.confirmTitle(def.name), w.confirmBody, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Switch', onPress: run },
    ]);
  };

  return (
    <Screen title={w.title} subtitle={w.subtitle} back scrollRef={scrollRef} refreshing={overview.isRefetching} onRefresh={() => void overview.refetch()}>
      {choose.error ? <Notice tone="danger">{errorMessage(choose.error)}</Notice> : null}
      <Async query={overview}>
        {(o) => {
          const rows = buildRows(o);
          const names = new Map(o.attributes.map((a) => [a.key, a.name]));
          const scores = new Map(o.attributes.map((a) => [a.key, a.current]));
          const nameOf = (key: string) => names.get(key) ?? key;
          const current = rows.find((r) => r.status.kind === 'current') ?? null;
          const next = rows.find((r) => r.status.kind !== 'current' && r.status.kind !== 'unlocked') ?? null;
          const featured = rows.find((r) => r.def.key === open) ?? current ?? next ?? rows[0] ?? null;
          const since = current ? history.data?.classes.filter((c) => c.classKey === current.def.key && !c.endedAt).at(-1)?.selectedAt : undefined;

          return (
            <>
              <Hero current={current} featured={featured} since={since} scores={scores} nameOf={nameOf} />
              {next ? <NextUp row={next} nameOf={nameOf} /> : null}

              <Section title={w.others}>
                {rows.map((r) => (
                  <ClassRow
                    key={r.def.key}
                    row={r}
                    expanded={open === r.def.key}
                    onToggle={() => {
                      const free = (r.status.kind === 'current' || r.status.kind === 'unlocked' || r === next) && r.status.kind !== 'pro';
                      if (!hasPro && !free && open !== r.def.key) { showProLimit('classPaths', 0); return; }
                      setOpen(open === r.def.key ? null : r.def.key);
                    }}
                    scores={scores}
                    nameOf={nameOf}
                    loading={choose.isPending && choose.variables === r.def.key}
                    disabled={choose.isPending}
                    onTake={() => take(r.def, current !== null)}
                    hasCurrent={current !== null}
                  />
                ))}
              </Section>
              <T variant="tiny" center color={colors.textMuted}>{w.keepNote}</T>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

/** Your type (or the one you are looking at), drawn over your tested attributes. */
function Hero({ current, featured, since, scores, nameOf }: { current: Entry | null; featured: Entry | null; since?: string; scores: Map<string, number | null>; nameOf: (k: string) => string }) {
  const shape = featured ? radarAxes(featured, scores, nameOf) : [];
  return (
    <Card accent={current?.def.color} style={{ marginBottom: space.md }}>
      {current ? (
        <Row>
          <ProgressionBadge kind="class" badgeKey={current.def.key} size={64} label={current.def.name} />
          <View style={{ flex: 1 }}>
            <T variant="label">{w.yours}</T>
            <T variant="title" color={current.def.color}>{current.def.name}</T>
            <T variant="small">{since ? `${current.def.archetype} · since ${formatDate(since)}` : current.def.archetype}</T>
          </View>
        </Row>
      ) : (
        <View>
          <T variant="heading">{w.none}</T>
          <T variant="small" style={{ marginTop: space.xs }}>{w.noneBody}</T>
        </View>
      )}
      {featured && shape.length >= 3 ? (
        <View style={{ marginTop: space.md }}>
          <RadarChart axes={shape} color={featured.def.color} size={200} />
          <T variant="tiny" center color={colors.textMuted} style={{ marginTop: space.xs }}>
            {`Shaded: what ${featured.def.name} asks for. Outline: your tested results.`}
          </T>
        </View>
      ) : null}
    </Card>
  );
}

/** The core attributes for a physical type, or the type's own drivers for the habit and mind types. */
function radarAxes(r: Entry, scores: Map<string, number | null>, nameOf: (k: string) => string) {
  const threshold = r.affinity.requirement?.unlockAffinity ?? r.def.unlockAffinity;
  const drivers = new Set(r.affinity.drivers.map((d) => d.attributeKey));
  const keys = [...drivers].every((k) => CORE_KEYS.has(k)) ? CORE_ATTRIBUTES.map((a) => a.key) : [...drivers];
  return keys.map((k) => ({ label: nameOf(k), you: scores.get(k) ?? null, reference: drivers.has(k) ? threshold : 0 }));
}

/** The closest type still locked, and the one thing that would move it. */
function NextUp({ row, nameOf }: { row: Entry; nameOf: (k: string) => string }) {
  const s = row.status;
  const detail =
    s.kind === 'needs' ? `Test ${s.attributeKeys.map(nameOf).join(', ')} to unlock it.`
    : s.kind === 'points' ? `${s.points} points to go. Keep training and retest to close the gap.`
    : 'Do an assessment to start measuring it.';
  const testKey = s.kind === 'needs' ? s.attributeKeys[0] : undefined;
  return (
    <Card style={{ marginBottom: space.md }}>
      <T variant="label">Closest next</T>
      <Row style={{ marginTop: space.sm }}>
        <ProgressionBadge kind="class" badgeKey={row.def.key} size={40} label={row.def.name} />
        <View style={{ flex: 1 }}>
          <T variant="heading">{row.def.name}</T>
          <T variant="small">{detail}</T>
        </View>
      </Row>
      <Button
        label={testKey ? `Test ${nameOf(testKey)}` : 'Open assessments'}
        icon="ruler"
        variant="secondary"
        small
        onPress={() => (testKey ? router.push({ pathname: '/attributes/[key]', params: { key: testKey } }) : (trackPromptTap('classes', 'catalogue'), router.push(catalogueHref('classes'))))}
        style={{ marginTop: space.md, alignSelf: 'flex-start' }}
      />
    </Card>
  );
}

function statusPill(r: Entry, nameOf: (k: string) => string) {
  const s = r.status;
  switch (s.kind) {
    case 'current': return <Pill label="Current" color={r.def.color} icon="check" />;
    case 'unlocked': return <Pill label="Unlocked" color={r.def.color} icon="sparkle" />;
    case 'untested': return <Pill label="Not measured yet" color={colors.textMuted} icon="lock" />;
    case 'needs': return <Pill label={`Needs: ${s.attributeKeys.map(nameOf).join(', ')}`} color={colors.warning} icon="lock" />;
    case 'points': return <Pill label={`${s.points} to go`} color={colors.textMuted} icon="lock" />;
    case 'pro': return <Pill label="Pro" color={colors.textMuted} icon="lock" />;
  }
}

function ClassRow({ row, expanded, onToggle, scores, nameOf, loading, disabled, onTake, hasCurrent }: {
  row: Entry; expanded: boolean; onToggle: () => void; scores: Map<string, number | null>; nameOf: (k: string) => string;
  loading: boolean; disabled: boolean; onTake: () => void; hasCurrent: boolean;
}) {
  const { def, affinity, status } = row;
  const reached = status.kind === 'current' || status.kind === 'unlocked';
  const threshold = affinity.requirement?.unlockAffinity ?? (affinity as { unlockAffinity?: number }).unlockAffinity ?? def.unlockAffinity;
  const measured = status.kind !== 'untested' && !(status.kind === 'pro' && !status.measured);
  const score = measured ? `${Math.round(affinity.affinity)} of ${threshold}` : 'Not measured yet';
  return (
    <Card accent={status.kind === 'current' ? def.color : undefined} style={{ marginBottom: space.sm, paddingVertical: space.md }}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={tr(`${def.name}, ${def.archetype}. Profile match ${score}.`)}
        accessibilityHint={tr(expanded ? 'Hides the details' : 'Shows what it takes')}>
        <Row align="center">
          <View style={{ opacity: reached ? 1 : 0.55 }}>
            <ProgressionBadge kind="class" badgeKey={def.key} size={40} label={def.name} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
              <T variant="heading" color={reached ? def.color : colors.text}>{def.name}</T>
              {statusPill(row, nameOf)}
            </Row>
            <T variant="small">{def.archetype}</T>
          </View>
          <View style={expanded ? { transform: [{ rotate: '180deg' }] } : undefined}><Icon name="chevronDown" size={16} color={colors.textMuted} /></View>
        </Row>
        <View style={{ marginTop: space.sm }}>
          <ProgressBar value={measured ? affinity.affinity : 0} marker={threshold} color={reached ? def.color : colors.textMuted} />
          <T variant="tiny" color={colors.textMuted} style={{ marginTop: space.xs }}>{`Profile match ${score}`}</T>
        </View>
      </Pressable>

      {expanded ? (
        <View style={{ marginTop: space.md, gap: space.sm }}>
          <T variant="body">{def.tagline}</T>
          <T variant="small">{def.lore}</T>
          <T variant="label" style={{ marginTop: space.xs }}>Built from</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {[...affinity.drivers].sort((a, b) => b.weight - a.weight).map((d) => {
              const value = scores.get(d.attributeKey);
              // `assessed` is missing on older snapshots: the attribute's own score says the same thing.
              const tested = d.assessed ?? (value !== null && value !== undefined);
              return (
                <Chip
                  key={d.attributeKey}
                  label={tested && value != null ? `${nameOf(d.attributeKey)} · ${Math.round(value)}` : `${nameOf(d.attributeKey)} · not tested`}
                  icon={tested ? 'check' : 'ruler'}
                  color={tested ? colors.text : colors.warning}
                  onPress={() => router.push({ pathname: '/attributes/[key]', params: { key: d.attributeKey } })}
                />
              );
            })}
          </View>
          {status.kind === 'unlocked' ? (
            <Button label={hasCurrent ? w.take(def.name) : w.takeFirst(def.name)} small loading={loading} disabled={disabled} onPress={onTake} style={{ marginTop: space.xs, alignSelf: 'flex-start' }} />
          ) : null}
        </View>
      ) : status.kind === 'unlocked' ? (
        <Button label={hasCurrent ? w.take(def.name) : w.takeFirst(def.name)} variant="secondary" small loading={loading} disabled={disabled} onPress={onTake} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
      ) : null}
    </Card>
  );
}
