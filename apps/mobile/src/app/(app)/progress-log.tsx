import { getRank } from '@ascensis/engine';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useProgressionEvents, useXpLog, type ProgressionEventRow, type XpEntry } from '@/api/community';
import { Async, Card, Chip, EmptyState, hasIcon, Icon, ProgressBar, Row, Screen, Section, Segmented, T, type IconName } from '@/components/ui';
import { copy } from '@/edition';
import { formatDate, formatMonth, formatNumber } from '@/lib/format';
import { classWords } from '@/lib/profileWords';
import { colors, space } from '@/theme';
import { ProHistoryNotice } from '@/components/billing/ProPaywall';

type Tab = 'xp' | 'highlights';
const RANGES = [14, 30, 90];

const SOURCE: Record<string, { label: string; icon: IconName }> = {
  activity: { label: 'Activity', icon: 'run' },
  habit: { label: 'Habit', icon: 'leaf' },
  quest: { label: 'Quest', icon: 'scroll' },
  assessment: { label: 'Assessment', icon: 'ruler' },
  record: { label: 'Personal record', icon: 'bolt' },
  milestone: { label: 'Milestone', icon: 'crest' },
  achievement: { label: 'Achievement', icon: 'trophy' },
  challenge: { label: 'Challenge', icon: 'flag' },
  rivalry: { label: 'Rivalry', icon: 'swords' },
  game: { label: 'Mind game', icon: 'sparkle' },
  guild: { label: 'Guild', icon: 'banner' },
};

/** Where your XP came from, and the big moments of your progress, newest first. */
export default function ProgressLog() {
  const [tab, setTab] = useState<Tab>('xp');
  return (
    <Screen title="Progress history" back>
      <ProHistoryNotice />
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'xp', label: 'XP' }, { value: 'highlights', label: 'Highlights' }]} />
      <View style={{ height: space.md }} />
      {tab === 'xp' ? <XpTab /> : <HighlightsTab />}
    </Screen>
  );
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const signedXp = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${formatNumber(Math.abs(n))}`;

/** One bar per day of the range, zero days included, so streaks and gaps are visible at a glance. */
function DailyBars({ totals, days, now }: { totals: { date: string; total: number }[]; days: number; now: number }) {
  const byDate = new Map(totals.map((d) => [d.date, d.total]));
  const series = Array.from({ length: days }, (_, i) => {
    const date = iso(new Date(now - (days - 1 - i) * 86_400_000));
    return Math.max(0, byDate.get(date) ?? 0);
  });
  const peak = Math.max(1, ...series);
  return (
    <View style={styles.bars} accessibilityLabel={`${series.filter((v) => v > 0).length} active days`}>
      {series.map((v, i) => (
        <View key={i} style={[styles.bar, { height: v > 0 ? Math.max(3, (v / peak) * 48) : 2, backgroundColor: v > 0 ? colors.gold : colors.line }]} />
      ))}
    </View>
  );
}

function XpTab() {
  const [days, setDays] = useState(14);
  const [now] = useState(() => Date.now());
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const log = useXpLog(days);
  return (
    <Async query={log}>
      {({ entries, days: totals }) => {
        const sum = totals.reduce((s, d) => s + d.total, 0);
        const byDay = new Map<string, XpEntry[]>();
        for (const e of entries) byDay.set(e.localDate, [...(byDay.get(e.localDate) ?? []), e]);
        // XP by source, biggest first: the direct answer to "where did my XP come from?".
        const bySource = new Map<string, number>();
        for (const e of entries) if (e.amount > 0) bySource.set(e.sourceType, (bySource.get(e.sourceType) ?? 0) + e.amount);
        const sources = [...bySource].sort((a, b) => b[1] - a[1]);
        const earned = sources.reduce((s, [, v]) => s + v, 0);
        const dayList = [...byDay];
        return (
          <>
            <Card>
              <Row style={{ justifyContent: 'space-between' }} align="flex-start">
                <View>
                  <T variant="number" color={colors.gold} style={{ fontSize: 30, lineHeight: 36 }}>{`${signedXp(sum)} XP`}</T>
                  <T variant="label">{`Last ${days} days`}</T>
                </View>
                <Row gap={space.xs}>
                  {RANGES.map((d) => <Chip key={d} label={`${d} d`} selected={days === d} onPress={() => setDays(d)} />)}
                </Row>
              </Row>
              <DailyBars totals={totals} days={days} now={now} />
              {sources.length > 0 ? (
                <View style={{ marginTop: space.md, gap: space.sm }}>
                  {sources.slice(0, 4).map(([type, amount]) => {
                    const source = SOURCE[type] ?? { label: type, icon: 'star' as IconName };
                    return (
                      <View key={type}>
                        <Row gap={space.sm}>
                          <Icon name={source.icon} size={14} color={colors.textMuted} />
                          <T variant="small" color={colors.text} style={{ flex: 1 }}>{source.label}</T>
                          <T variant="small">{`${Math.round((amount / earned) * 100)}%`}</T>
                          <T variant="small" color={colors.text} style={{ width: 56, textAlign: 'right' }}>{formatNumber(amount)}</T>
                        </Row>
                        <View style={{ marginTop: 3 }}><ProgressBar value={amount} max={earned} height={3} /></View>
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </Card>

            {entries.length === 0 ? (
              <View style={{ marginTop: space.lg }}><EmptyState icon="flame" title="No XP yet" body={`Nothing earned in the last ${days} days. Log an activity to start.`} /></View>
            ) : (
              <Section title="By day" style={{ marginTop: space.lg }}>
                <Card style={{ paddingVertical: space.xs }}>
                  {dayList.map(([date, list], di) => {
                    const total = list.reduce((s, e) => s + e.amount, 0);
                    // The two most recent days start open; older days show their total until tapped.
                    const expanded = open[date] ?? di < 2;
                    return (
                      <View key={date} style={di > 0 ? styles.divider : null}>
                        <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setOpen((o) => ({ ...o, [date]: !expanded }))} style={styles.dayHead}>
                          <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={14} color={colors.textMuted} />
                          <T variant="bodyStrong" style={{ flex: 1 }}>{formatDate(date)}</T>
                          <T variant="tiny">{`${list.length} entries`}</T>
                          <T variant="bodyStrong" color={total < 0 ? colors.danger : colors.gold} style={{ width: 64, textAlign: 'right' }}>{signedXp(total)}</T>
                        </Pressable>
                        {expanded ? (
                          <View style={{ paddingBottom: space.sm, gap: space.xs }}>
                            {list.map((e) => {
                              const source = SOURCE[e.sourceType] ?? { label: e.sourceType, icon: 'star' as IconName };
                              return (
                                <Row key={e.id} gap={space.sm} style={{ paddingLeft: 22 }}>
                                  <Icon name={source.icon} size={14} color={colors.textFaint} />
                                  <T variant="small" color={colors.text} style={{ flex: 1 }} numberOfLines={2}>{e.reason}</T>
                                  <T variant="small" color={e.amount < 0 ? colors.danger : colors.text}>{signedXp(e.amount)}</T>
                                </Row>
                              );
                            })}
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </Card>
              </Section>
            )}
            <T variant="tiny" center style={{ marginTop: space.lg }}>Negative amounts are XP taken back, for example when an activity is deleted or a reward is withdrawn.</T>
          </>
        );
      }}
    </Async>
  );
}

/** The moments worth looking back on. Routine bookkeeping events are left out. */
function describe(e: ProgressionEventRow): { icon: IconName; title: string; body?: string; color: string } | null {
  const p = e.payload as Record<string, unknown>;
  const s = (key: string) => (typeof p[key] === 'string' || typeof p[key] === 'number' ? String(p[key]) : undefined);
  switch (e.type) {
    case 'level_up': return { icon: 'flame', title: `Reached level ${s('to') ?? ''}`.trim(), color: colors.gold };
    case 'rank_up': { const rank = getRank(s('to') ?? ''); return { icon: 'mountain', title: `Rank earned: ${rank?.name ?? s('name') ?? ''}`, body: rank?.epithet ?? s('epithet'), color: rank?.color ?? colors.gold }; }
    case 'rank_revised': return { icon: 'mountain', title: `Rank recalculated: ${getRank(s('to') ?? '')?.name ?? s('name') ?? ''}`, body: s('reason'), color: colors.textMuted };
    case 'evolved': return { icon: 'flame', title: `${copy.historyEvolved}: ${s('name') ?? ''}`, body: s('tagline'), color: colors.lume };
    case 'evolution_available': return { icon: 'flame', title: copy.evolutionAvailableEyebrow, body: s('name'), color: colors.lume };
    case 'achievement_unlocked': return { icon: hasIcon(s('icon') ?? '') ? (s('icon') as IconName) : 'trophy', title: s('title') ?? 'Achievement unlocked', body: s('description'), color: colors.gold };
    case 'achievement_removed': return { icon: hasIcon(s('icon') ?? '') ? (s('icon') as IconName) : 'trophy', title: `Achievement removed: ${s('title') ?? ''}`, body: [Number(s('xp') ?? 0) ? `−${s('xp')} XP` : null, s('reason')].filter(Boolean).join('. '), color: colors.textMuted };
    case 'class_unlocked': return { icon: 'star', title: classWords.unlockedLog(s('name') ?? ''), body: s('tagline'), color: colors.lume };
    case 'personal_record': return { icon: 'bolt', title: `Personal record: ${s('label') ?? ''}`, body: s('value') ? `${s('value')} ${s('unit') ?? ''}` : undefined, color: colors.gold };
    case 'quest_completed': return { icon: 'scroll', title: `Quest completed${s('title') ? `: ${s('title')}` : ''}`, color: colors.success };
    case 'challenge_completed': return { icon: 'flag', title: `Challenge completed${s('title') ? `: ${s('title')}` : ''}`, color: colors.success };
    case 'collective_quest_completed': return { icon: 'users', title: `Guild quest completed${s('title') ? `: ${s('title')}` : ''}`, color: colors.success };
    case 'guild_level_up': return { icon: 'banner', title: `${s('guildName') ?? s('name') ?? 'Your guild'} reached level ${s('to') ?? s('level') ?? ''}`.trim(), color: colors.gold };
    case 'rivalry_completed': {
      const outcome = s('outcome');
      return { icon: 'swords', title: outcome === 'won' ? 'Rivalry won' : outcome === 'lost' ? 'Rivalry lost' : outcome === 'draw' ? 'Rivalry drawn' : 'Rivalry finished', body: s('rival') ? `Against ${s('rival')}` : undefined, color: outcome === 'won' ? colors.gold : colors.text };
    }
    case 'rediscovery_started': return { icon: 'ember', title: copy.rekindleEyebrow, body: s('name'), color: colors.warning };
    case 'pause_started': return { icon: 'anchor', title: 'Pause started', color: colors.lume };
    case 'pause_ended': return { icon: 'anchor', title: 'Back from a pause', color: colors.lume };
    default: return null;
  }
}

function HighlightsTab() {
  const events = useProgressionEvents();
  return (
    <Async query={events}>
      {({ events: list }) => {
        const shown = list.map((e) => ({ e, d: describe(e) })).filter((x): x is { e: ProgressionEventRow; d: NonNullable<ReturnType<typeof describe>> } => x.d !== null);
        if (shown.length === 0) return <EmptyState icon="star" title="No highlights yet" body="Level-ups, ranks, records and achievements appear here as you earn them." />;
        const months: { key: string; items: typeof shown }[] = [];
        for (const x of shown) {
          const key = formatMonth(x.e.createdAt);
          const last = months[months.length - 1];
          if (last?.key === key) last.items.push(x);
          else months.push({ key, items: [x] });
        }
        return (
          <>
            {months.map((m, mi) => (
              <Section key={m.key} title={m.key} style={{ marginTop: mi === 0 ? 0 : space.lg }}>
                <Card style={{ paddingVertical: space.xs }}>
                  {m.items.map(({ e, d }, i) => (
                    <Row key={e.id} gap={space.sm} align="flex-start" style={[{ paddingVertical: space.sm }, i > 0 ? styles.divider : null]}>
                      <View style={[styles.badge, { backgroundColor: `${d.color}22` }]}><Icon name={d.icon} size={16} color={d.color} /></View>
                      <View style={{ flex: 1 }}>
                        <T variant="bodyStrong" numberOfLines={2}>{d.title}</T>
                        {d.body ? <T variant="tiny" numberOfLines={2}>{d.body}</T> : null}
                      </View>
                      <T variant="tiny">{formatDate(e.createdAt, false)}</T>
                    </Row>
                  ))}
                </Card>
              </Section>
            ))}
          </>
        );
      }}
    </Async>
  );
}

const styles = StyleSheet.create({
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 50, marginTop: space.md },
  bar: { flex: 1, borderRadius: 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.md, minHeight: 48 },
  badge: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
