import { useState } from 'react';
import { View } from 'react-native';
import { useAchievements } from '@/api/hooks';
import type { Achievement } from '@/api/types';
import { ACHIEVEMENT_ART } from '@/components/art/achievementArt';
import { hasPracticeArt, ladderOf } from '@/components/art/practiceArt';
import { TrophyMedal } from '@/components/art/TrophyMedal';
import { Async, Card, Field, hasIcon, Icon, Pill, ProgressBar, Row, Screen, Section, Segmented, T, type IconName, type ScreenRow } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const CATEGORY: Record<string, string> = { journey: 'The journey', craft: 'Craft', measure: 'Measure', fellowship: 'Fellowship', legacy: 'Legacy', mind: 'Mind' };

export default function Achievements() {
  const achievements = useAchievements();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'owned'>('all');
  const needle = query.trim().toLowerCase();
  const rows: ScreenRow[] = Object.keys(CATEGORY).flatMap((category) => {
    const list = (achievements.data?.items ?? []).filter((a) => a.category === category && (filter === 'all' || !!a.unlockedAt) && (!needle || `${a.title} ${a.description} ${CATEGORY[category]}`.toLowerCase().includes(needle)));
    if (list.length === 0) return [];
    return [
      { key: `category:${category}`, render: () => <Section title={CATEGORY[category]!} /> },
      ...groupPractice(list).map((g) => (Array.isArray(g)
        ? { key: `practice:${g[0]!.key.replace(/_[1-4]$/, '')}`, render: () => <PracticeCard tiers={g} /> }
        : { key: g.key, render: () => <AchievementCard a={g} /> })),
    ];
  });
  return (
    <Screen title="Achievements" back rows={rows} refreshing={achievements.isRefetching} onRefresh={() => void achievements.refetch()}>
      <Field label="Search achievements" value={query} onChangeText={setQuery} placeholder={trMaybe('Search by name or category')} autoCorrect={false} returnKeyType="search" style={{ marginTop: space.md }} />
      <View style={{ marginBottom: space.md }}>
        <Segmented<'all' | 'owned'> value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'owned', label: 'Owned only' }]} />
      </View>
      <Async query={achievements}>
        {({ unlocked, total }) => (
          <Card>
            <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
              <T variant="heading">{unlocked} of {total} unlocked</T>
              <T variant="small">{Math.round((unlocked / Math.max(1, total)) * 100)}%</T>
            </Row>
            <ProgressBar value={unlocked} max={total} />
            <T variant="tiny" style={{ marginTop: space.sm }}>They count what you have done, and nothing is taken back for time away. Streak medals count your best run ever.</T>
          </Card>
        )}
      </Async>
    </Screen>
  );
}

/**
 * The tiers of one ladder (a sport's practice trophies, a signature trophy) become a single entry, placed where
 * the sport's first tier was. Everything else stays one card per trophy.
 */
function groupPractice(list: Achievement[]): (Achievement | Achievement[])[] {
  const groups = new Map<string, Achievement[]>();
  const out: (Achievement | Achievement[])[] = [];
  for (const a of list) {
    const family = ladderOf(a.key);
    if (!family) { out.push(a); continue; }
    let g = groups.get(family);
    if (!g) { g = []; groups.set(family, g); out.push(g); }
    g.push(a);
  }
  for (const g of groups.values()) g.sort((x, y) => x.key.localeCompare(y.key));
  // Sports the athlete has started come first: most tiers earned, then closest to the next one.
  const rank = (g: Achievement[]) => {
    const next = g.find((t) => !t.unlockedAt);
    return [g.filter((t) => t.unlockedAt).length, next?.progress ? next.progress.current / next.progress.target : 0];
  };
  const slots = out.flatMap((g, i) => (Array.isArray(g) ? [i] : []));
  const sorted = slots.map((i) => out[i] as Achievement[]).sort((a, b) => rank(b)[0]! - rank(a)[0]! || rank(b)[1]! - rank(a)[1]!);
  slots.forEach((i, n) => { out[i] = sorted[n]!; });
  return out;
}

/** One sport's ladder: the four tier medals, the highest one earned, and what the next asks. */
function PracticeCard({ tiers }: { tiers: Achievement[] }) {
  const earned = tiers.filter((t) => !!t.unlockedAt);
  const top = earned[earned.length - 1];
  const next = tiers.find((t) => !t.unlockedAt);
  const lead = top ?? tiers[0]!;
  return (
    <Card style={{ marginBottom: space.sm }} accent={top ? colors.goldDeep : undefined}>
      <View>
        <View style={{ flexDirection: 'row', gap: space.sm, marginBottom: space.sm }}>
          {tiers.map((t) => <TrophyMedal key={t.key} kind="achievement" category={t.category} icon={t.icon} size={48} locked={!t.unlockedAt} label={t.title} artKey={t.key} />)}
        </View>
        <View>
          <T variant="heading" color={top ? colors.text : colors.textMuted}>{next ? `Next: ${next.title}` : lead.title}</T>
          <T variant="small">{(next ?? lead).description}</T>
          {next?.progress ? <View style={{ marginTop: space.xs }}><ProgressBar value={next.progress.current} max={next.progress.target} /></View> : null}
          {next?.progress ? <T variant="tiny">{`${next.progress.current} / ${next.progress.target}`}</T> : null}
          {top ? <T variant="tiny">Unlocked {formatDate(top.unlockedAt!, false)}</T> : null}
        </View>
      </View>
    </Card>
  );
}

function AchievementCard({ a }: { a: Achievement }) {
  const icon: IconName = hasIcon(a.icon) ? a.icon : 'trophy';
  const done = !!a.unlockedAt;
  return (
    <Card style={{ marginBottom: space.sm, opacity: done || ACHIEVEMENT_ART[a.key] || hasPracticeArt(a.key) ? 1 : 0.55 }} accent={done ? colors.goldDeep : undefined}>
      <Row>
        {ACHIEVEMENT_ART[a.key] || hasPracticeArt(a.key) ? (
          <TrophyMedal kind="achievement" category={a.category} icon={a.icon} size={48} locked={!done} label={a.title} artKey={a.key} />
        ) : (
          <Icon name={done ? icon : 'lock'} color={done ? colors.gold : colors.textFaint} />
        )}
        <View style={{ flex: 1 }}>
          <T variant="heading" color={done ? colors.text : colors.textMuted}>{a.title}</T>
          <T variant="small">{a.description}</T>
          {done ? <T variant="tiny">Unlocked {formatDate(a.unlockedAt!, false)}</T> : null}
        </View>
        {a.xp > 0 ? <Pill label={`${a.xp} XP`} color={done ? colors.gold : colors.textFaint} /> : null}
      </Row>
    </Card>
  );
}
