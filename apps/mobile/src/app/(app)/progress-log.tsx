import { getRank } from '@ascensis/engine';
import { useState } from 'react';
import { View } from 'react-native';
import { useProgressionEvents, useXpLog, type ProgressionEventRow, type XpEntry } from '@/api/community';
import { Async, Card, Chip, EmptyState, hasIcon, Icon, Row, Screen, Segmented, T, type IconName } from '@/components/ui';
import { copy } from '@/edition';
import { formatDate, formatNumber } from '@/lib/format';
import { classWords } from '@/lib/profileWords';
import { colors, space } from '@/theme';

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
    <Screen title="Progress history" subtitle="Every XP you earned, and the moments that mattered." back>
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ value: 'xp', label: 'XP' }, { value: 'highlights', label: 'Highlights' }]} />
      <View style={{ height: space.lg }} />
      {tab === 'xp' ? <XpTab /> : <HighlightsTab />}
    </Screen>
  );
}

function XpTab() {
  const [days, setDays] = useState(14);
  const log = useXpLog(days);
  return (
    <>
      <Row gap={space.sm} style={{ marginBottom: space.md }}>
        {RANGES.map((d) => <Chip key={d} label={`${d} days`} selected={days === d} onPress={() => setDays(d)} />)}
      </Row>
      <Async query={log}>
        {({ entries, days: totals }) => {
          if (entries.length === 0) return <EmptyState icon="flame" title="No XP yet" body={`Nothing earned in the last ${days} days. Log an activity to start.`} />;
          const sum = totals.reduce((s, d) => s + d.total, 0);
          const byDay = new Map<string, XpEntry[]>();
          for (const e of entries) byDay.set(e.localDate, [...(byDay.get(e.localDate) ?? []), e]);
          return (
            <>
              <Card style={{ marginBottom: space.md }}>
                <T variant="numberSmall" color={colors.gold}>{`${sum >= 0 ? '+' : ''}${formatNumber(sum)} XP`}</T>
                <T variant="label">{`Last ${days} days`}</T>
              </Card>
              {[...byDay].map(([date, list]) => {
                const total = list.reduce((s, e) => s + e.amount, 0);
                return (
                  <View key={date} style={{ marginBottom: space.md }}>
                    <Row style={{ justifyContent: 'space-between', marginBottom: space.xs }}>
                      <T variant="label">{formatDate(date)}</T>
                      <T variant="bodyStrong" color={colors.gold}>{`${total >= 0 ? '+' : ''}${formatNumber(total)}`}</T>
                    </Row>
                    <Card style={{ paddingVertical: space.xs }}>
                      {list.map((e) => {
                        const source = SOURCE[e.sourceType] ?? { label: e.sourceType, icon: 'star' as IconName };
                        return (
                          <Row key={e.id} align="flex-start" style={{ paddingVertical: space.sm }}>
                            <Icon name={source.icon} size={18} color={colors.textMuted} />
                            <View style={{ flex: 1 }}>
                              <T variant="body">{e.reason}</T>
                              <T variant="tiny">{source.label}</T>
                            </View>
                            <T variant="bodyStrong" color={e.amount < 0 ? colors.danger : colors.text}>{`${e.amount > 0 ? '+' : ''}${formatNumber(e.amount)}`}</T>
                          </Row>
                        );
                      })}
                    </Card>
                  </View>
                );
              })}
              <T variant="tiny" center>Negative amounts are XP taken back, for example when an activity is deleted or a reward is withdrawn.</T>
            </>
          );
        }}
      </Async>
    </>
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
        return (
          <Card style={{ paddingVertical: space.xs }}>
            {shown.map(({ e, d }) => (
              <Row key={e.id} align="flex-start" style={{ paddingVertical: space.sm }}>
                <Icon name={d.icon} size={20} color={d.color} />
                <View style={{ flex: 1 }}>
                  <T variant="body">{d.title}</T>
                  {d.body ? <T variant="small">{d.body}</T> : null}
                  <T variant="tiny">{formatDate(e.createdAt, false)}</T>
                </View>
              </Row>
            ))}
          </Card>
        );
      }}
    </Async>
  );
}
