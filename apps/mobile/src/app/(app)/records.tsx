import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRecords } from '@/api/hooks';
import { Async, Card, Chip, EmptyState, Icon, Pill, Row, Screen, Section, T, type IconName } from '@/components/ui';
import { formatAssessmentValue, formatDate, relativeTime } from '@/lib/format';
import { useUnits } from '@/lib/units';
import { colors, space } from '@/theme';
import { ProHistoryNotice } from '@/components/billing/ProPaywall';

type Category = 'strength' | 'running' | 'cycling' | 'swimming' | 'wod' | 'other';
const CATEGORY: Record<Category, { label: string; icon: IconName }> = {
  strength: { label: 'Strength', icon: 'dumbbell' },
  running: { label: 'Running', icon: 'run' },
  cycling: { label: 'Cycling', icon: 'bike' },
  swimming: { label: 'Swimming', icon: 'swim' },
  wod: { label: 'WODs', icon: 'bolt' },
  other: { label: 'Other', icon: 'bolt' },
};
const ORDER: Category[] = ['strength', 'running', 'cycling', 'swimming', 'wod', 'other'];

/** Record keys carry their family as a prefix: e1rm:, reps:, hold:, run…, ride…, swim…. */
function categoryOf(key: string): Category {
  if (/^(e1rm|reps|hold):/.test(key)) return 'strength';
  if (key.startsWith('run')) return 'running';
  if (key.startsWith('ride')) return 'cycling';
  if (key.startsWith('swim')) return 'swimming';
  if (key.startsWith('wod:')) return 'wod';
  return 'other';
}

const DAY = 86_400_000;
/** Lower is better for times; everything else in the record list is "more is better". */
const lowerIsBetter = (unit: string) => unit === 'sec';

type Entry = { id: string; key: string; label: string; value: number; unit: string; achievedAt: string };

export default function Records() {
  const units = useUnits();
  const records = useRecords();
  const [filter, setFilter] = useState<Category | 'all'>('all');
  const [now] = useState(() => Date.now());
  return (
    <Screen title="Personal records" back refreshing={records.isRefetching} onRefresh={() => void records.refetch()}>
      <ProHistoryNotice />
      <Async query={records}>
        {({ bests, recent }) => {
          if (bests.length === 0) {
            return <EmptyState icon="bolt" title="No records yet" body="Log lifts with sets, runs with distance and time, or rides and swims. Your bests are tracked automatically." action="Log an activity" onAction={() => router.push('/log')} />;
          }
          const value = (e: Entry) => formatAssessmentValue(e.value, e.unit, units);
          // How much a recent record beat the one before it, when that earlier record is in the list.
          const gain = (e: Entry, i: number): string | null => {
            const prev = (recent).slice(i + 1).find((x) => x.key === e.key);
            if (!prev) return null;
            const d = Math.abs(e.value - prev.value);
            // A difference between two AMRAP scores is not a number of rounds.
            if (d === 0 || e.unit === 'rounds') return null;
            return `${lowerIsBetter(e.unit) ? '−' : '+'}${formatAssessmentValue(d, e.unit, units)}`;
          };
          const month = recent.filter((r) => Date.parse(r.achievedAt) >= now - 30 * DAY).length;
          const latest = recent[0];
          const counts = new Map<Category, number>();
          for (const b of bests) counts.set(categoryOf(b.key), (counts.get(categoryOf(b.key)) ?? 0) + 1);
          const present = ORDER.filter((c) => counts.has(c));
          const groups = present.filter((c) => filter === 'all' || filter === c).map((c) => ({ c, items: bests.filter((b) => categoryOf(b.key) === c) }));

          return (
            <>
              {/* The latest record, and how active the last month was. */}
              <Card accent={colors.gold}>
                <Row gap={space.sm}>
                  <Icon name="bolt" size={16} color={colors.gold} />
                  <T variant="label" color={colors.gold} style={{ flex: 1 }}>Latest record</T>
                  <T variant="tiny">{`${month} in the last 30 days`}</T>
                </Row>
                {latest ? (
                  <Row style={{ marginTop: space.sm }} align="flex-end">
                    <View style={{ flex: 1 }}>
                      <T variant="heading" numberOfLines={2}>{latest.label}</T>
                      <T variant="tiny">{relativeTime(latest.achievedAt)}</T>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <T variant="number" color={colors.gold} style={{ fontSize: 30, lineHeight: 36 }}>{value(latest)}</T>
                      {gain(latest, 0) ? <T variant="small" color={colors.success}>{gain(latest, 0)}</T> : null}
                    </View>
                  </Row>
                ) : <T variant="small" style={{ marginTop: space.sm }}>{`${bests.length} all-time bests`}</T>}
              </Card>

              {present.length > 1 ? (
                <Row gap={space.xs} style={{ flexWrap: 'wrap', marginTop: space.md }}>
                  <Chip label="All" selected={filter === 'all'} onPress={() => setFilter('all')} />
                  {present.map((c) => <Chip key={c} label={`${CATEGORY[c].label} (${counts.get(c)})`} icon={CATEGORY[c].icon} selected={filter === c} onPress={() => setFilter(c)} />)}
                </Row>
              ) : null}

              {filter === 'all' && recent.length > 1 ? (
                <Section title="Recently broken" style={{ marginTop: space.lg }}>
                  <Card style={{ paddingVertical: space.xs }}>
                    {recent.slice(1, 5).map((r, i) => {
                      const g = gain(r, i + 1);
                      return (
                        <Row key={r.id} style={[styles.row, i > 0 ? styles.divider : null]}>
                          <Icon name={CATEGORY[categoryOf(r.key)].icon} size={16} color={colors.textMuted} />
                          <View style={{ flex: 1 }}>
                            <T variant="body" numberOfLines={1}>{r.label}</T>
                            <T variant="tiny">{relativeTime(r.achievedAt)}</T>
                          </View>
                          <View style={{ alignItems: 'flex-end' }}>
                            <T variant="bodyStrong">{value(r)}</T>
                            {g ? <T variant="tiny" color={colors.success}>{g}</T> : null}
                          </View>
                        </Row>
                      );
                    })}
                  </Card>
                </Section>
              ) : null}

              {groups.map(({ c, items }) => (
                <Section key={c} title={CATEGORY[c].label} style={{ marginTop: space.lg }}>
                  <Card style={{ paddingVertical: space.xs }}>
                    {items.map((r, i) => (
                      <Row key={r.id} style={[styles.row, i > 0 ? styles.divider : null]}>
                        <View style={{ flex: 1 }}>
                          <T variant="body" numberOfLines={2}>{r.label}</T>
                          <T variant="tiny">{formatDate(r.achievedAt, false)}</T>
                        </View>
                        {Date.parse(r.achievedAt) >= now - 14 * DAY ? <Pill label="New" color={colors.success} /> : null}
                        <T variant="bodyStrong" color={colors.gold}>{value(r)}</T>
                      </Row>
                    ))}
                  </Card>
                </Section>
              ))}

              <T variant="tiny" center style={{ marginTop: space.xl }}>Records come from accepted activities. Deleting an activity removes its records.</T>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: space.md, minHeight: 52 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
});
