import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useHistory } from '@/api/hooks';
import type { CalculationRun } from '@/api/types';
import { Async, Card, Chip, EmptyState, Icon, Row, Screen, Section, T, type IconName } from '@/components/ui';
import { formatDate, formatNumber, formatTime, titleCase } from '@/lib/format';
import { colors, confidenceColor, confidenceLabel, space } from '@/theme';
import { copy } from '@/edition';
import { trMaybe } from '@/lib/i18n';
import { ProHistoryNotice } from '@/components/billing/ProPaywall';

const TRIGGER: Record<string, string> = {
  character_created: 'Character created', activity_created: 'Activity logged', activity_updated: 'Activity edited', activity_deleted: 'Activity deleted', assessment_recorded: 'Assessment recorded',
  assessment_deleted: 'Result removed', milestone_recorded: 'Milestone recorded', quest_claimed: 'Quest claimed', daily_refresh: 'New day', health_sync: 'Health data synced',
  profile_updated: 'Profile updated', engine_upgraded: 'Rules updated', rest_days_updated: 'Rest days updated', evolved: copy.historyEvolved, guild_joined: 'Joined a guild', rivalry_due: 'Rivalry settled',
};

const TRIGGER_ICON: Record<string, IconName> = {
  activity_created: 'run', activity_updated: 'edit', activity_deleted: 'trash', assessment_recorded: 'ruler', assessment_deleted: 'trash',
  milestone_recorded: 'flag', quest_claimed: 'scroll', daily_refresh: 'sun', health_sync: 'heart', profile_updated: 'edit',
  engine_upgraded: 'gear', rest_days_updated: 'moon', evolved: 'sparkle', guild_joined: 'users', rivalry_due: 'swords', character_created: 'star',
};

type Change = CalculationRun['changes'][number];
type AttributeChange = Extract<Change, { kind: 'attribute' }>;

const DAY = 86_400_000;
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${formatNumber(Math.abs(Math.round(n)))}`;
const tone = (n: number) => (n > 0 ? colors.success : n < 0 ? colors.danger : colors.textMuted);

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

function dayTitle(iso: string, now: number) {
  const key = dayKey(iso);
  if (key === dayKey(new Date(now).toISOString())) return 'Today';
  if (key === dayKey(new Date(now - DAY).toISOString())) return 'Yesterday';
  return formatDate(iso);
}

const powerDelta = (run: CalculationRun) => run.changes.reduce((s, c) => (c.kind === 'power' && c.overall.from !== null ? s + c.overall.to - c.overall.from : s), 0);
const xpDelta = (run: CalculationRun) => run.changes.reduce((s, c) => (c.kind === 'xp' ? s + c.to - c.from : s), 0);

/** A signed number in its colour, with a small icon: the "what moved" at a glance. */
function Delta({ icon, value, label }: { icon: IconName; value: number; label: string }) {
  return (
    <Row gap={3} style={styles.delta}>
      <Icon name={icon} size={12} color={tone(value)} />
      <T variant="small" color={tone(value)} accessibilityLabel={`${trMaybe(label)} ${signed(value)}`}>{signed(value)}</T>
    </Row>
  );
}

/** One attribute that moved: name and change, with a new peak or a confidence step only when they happened. */
function AttributeLine({ c }: { c: AttributeChange }) {
  const from = c.current.from;
  const to = c.current.to;
  const moved = from !== null && to !== null && Math.round(to) !== Math.round(from);
  const peakUp = c.peak.to !== null && (c.peak.from === null || Math.round(c.peak.to) > Math.round(c.peak.from));
  const confidenceUp = c.confidence.from !== c.confidence.to;
  return (
    <Row gap={space.sm} align="flex-start">
      <T variant="tiny" color={colors.text} style={{ flex: 1 }} numberOfLines={2}>
        <T variant="tiny" color={colors.text}>{c.name}</T>
        {to !== null ? <T variant="tiny">{` ${Math.round(to)}`}</T> : null}
        {peakUp ? <>{' · '}<T variant="tiny" color={colors.gold}>{`New peak ${Math.round(c.peak.to!)}`}</T></> : null}
        {confidenceUp ? <>{' · '}<T variant="tiny" color={confidenceColor[c.confidence.to]}>{`Now ${confidenceLabel[c.confidence.to] ?? titleCase(c.confidence.to)}`}</T></> : null}
      </T>
      {moved ? <T variant="tiny" color={tone(to! - from!)}>{signed(to! - from!)}</T> : from === null && to !== null ? <T variant="tiny" color={colors.success}>New</T> : null}
    </Row>
  );
}

function RunRow({ run, rulesChanged, first }: { run: CalculationRun; rulesChanged: boolean; first: boolean }) {
  const hasPower = run.changes.some((c) => c.kind === 'power' && c.overall.from !== null);
  const hasXp = run.changes.some((c) => c.kind === 'xp');
  const attributes = run.changes.filter((c): c is AttributeChange => c.kind === 'attribute');
  const firstPower = run.changes.find((c) => c.kind === 'power' && c.overall.from === null);
  return (
    <View style={[styles.run, first ? null : styles.divider]}>
      <Row gap={space.sm}>
        <View style={styles.icon}><Icon name={TRIGGER_ICON[run.trigger] ?? 'refresh'} size={16} color={colors.textMuted} /></View>
        <View style={{ flex: 1 }}>
          <T variant="bodyStrong" numberOfLines={1}>{TRIGGER[run.trigger] ?? titleCase(run.trigger)}</T>
          <T variant="tiny">{formatTime(run.createdAt)}</T>
        </View>
        {hasPower ? <Delta icon="bolt" value={powerDelta(run)} label="Overall power" /> : null}
        {hasXp ? <Delta icon="star" value={xpDelta(run)} label="XP" /> : null}
      </Row>
      {attributes.length > 0 || firstPower || rulesChanged ? (
        <View style={styles.details}>
          {firstPower && firstPower.kind === 'power' ? <T variant="tiny" color={colors.text}>{`Overall power ${formatNumber(firstPower.overall.to)}`}</T> : null}
          {attributes.map((c, i) => <AttributeLine key={`${c.key}-${i}`} c={c} />)}
          {rulesChanged ? <T variant="tiny" color={colors.lume}>{`Rules updated to v${run.engineVersion}`}</T> : null}
        </View>
      ) : null}
    </View>
  );
}

/** The audit trail: every recalculation, what caused it, and what moved. Grouped by day, newest first. */
export default function CalculationHistory() {
  const history = useHistory();
  // Fixed per visit, so grouping and the weekly summary stay stable while the list is open.
  const [now] = useState(() => Date.now());
  const [filter, setFilter] = useState<'all' | 'power' | 'attributes'>('all');
  return (
    <Screen title="Why my numbers changed" back refreshing={history.isRefetching} onRefresh={() => void history.refetch()}>
      <ProHistoryNotice />
      <Async query={history}>
        {({ runs }) => {
          const meaningful = runs.filter((r) => r.changes.length > 0);
          if (meaningful.length === 0) return <EmptyState icon="clock" title="Nothing has changed yet" body="When an activity, a test or an edit moves your attributes, power or XP, the reason is recorded here." />;

          // Net change over the last week, so the answer to "what happened lately?" needs no scrolling.
          const weekAgo = now - 7 * DAY;
          const week = meaningful.filter((r) => Date.parse(r.createdAt) >= weekAgo);
          const weekPower = week.reduce((s, r) => s + powerDelta(r), 0);
          const weekXp = week.reduce((s, r) => s + xpDelta(r), 0);
          const weekAttributes = new Set(week.flatMap((r) => r.changes.filter((c) => c.kind === 'attribute').map((c) => (c as AttributeChange).key))).size;

          const movesPower = (r: CalculationRun) => powerDelta(r) !== 0;
          const movesAttributes = (r: CalculationRun) => r.changes.some((c) => c.kind === 'attribute');
          const visible = meaningful.filter((r) => (filter === 'power' ? movesPower(r) : filter === 'attributes' ? movesAttributes(r) : true));

          const days: { key: string; title: string; runs: CalculationRun[] }[] = [];
          for (const run of visible) {
            const key = dayKey(run.createdAt);
            const last = days[days.length - 1];
            if (last?.key === key) last.runs.push(run);
            else days.push({ key, title: dayTitle(run.createdAt, now), runs: [run] });
          }
          // Runs are newest first, so the rules changed at a run when the one before it in time (next in the list) ran older rules.
          const rulesChanged = (run: CalculationRun) => {
            const i = meaningful.indexOf(run);
            const older = meaningful[i + 1];
            return !!older && older.engineVersion !== run.engineVersion;
          };

          return (
            <>
              <Card>
                <T variant="label">Last 7 days</T>
                <Row style={{ marginTop: space.sm }} align="flex-start">
                  <Stat label="Overall power" value={signed(weekPower)} color={tone(weekPower)} />
                  <Stat label="XP" value={signed(weekXp)} color={tone(weekXp)} />
                  <Stat label="Attributes changed" value={String(weekAttributes)} color={colors.text} />
                </Row>
              </Card>

              <Row gap={space.xs} style={{ flexWrap: 'wrap', marginTop: space.md }}>
                <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
                <Chip label={`Power changes (${meaningful.filter(movesPower).length})`} icon="bolt" selected={filter === 'power'} onPress={() => setFilter('power')} />
                <Chip label={`Attribute changes (${meaningful.filter(movesAttributes).length})`} icon="sparkle" selected={filter === 'attributes'} onPress={() => setFilter('attributes')} />
              </Row>

              {days.length === 0 ? <Card style={{ marginTop: space.lg }}><T variant="small" center>Nothing in this filter yet.</T></Card> : null}

              {days.map((d) => (
                <Section key={d.key} title={d.title} style={{ marginTop: space.lg }}>
                  <Card style={{ paddingVertical: space.xs }}>
                    {d.runs.map((run, i) => <RunRow key={run.id} run={run} rulesChanged={rulesChanged(run)} first={i === 0} />)}
                  </Card>
                </Section>
              ))}

              <T variant="tiny" center style={{ marginTop: space.xl }}>{runs.length >= 100 ? 'Showing your 100 most recent recalculations.' : 'Every recalculation of your character, newest first.'}</T>
              <T variant="tiny" center style={{ marginTop: space.xs }}>{`Rules v${meaningful[0]!.engineVersion}`}</T>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View style={{ flex: 1 }}>
      <T variant="numberSmall" color={color}>{value}</T>
      <T variant="tiny" numberOfLines={2}>{label}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  run: { paddingVertical: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  icon: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  details: { marginTop: space.sm, marginLeft: 32 + space.sm, gap: 4 },
  delta: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, backgroundColor: colors.surfaceRaised },
});
