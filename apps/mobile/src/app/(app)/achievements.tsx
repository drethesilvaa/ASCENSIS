import { useState } from 'react';
import { View } from 'react-native';
import { useAchievements } from '@/api/hooks';
import { ACHIEVEMENT_ART } from '@/components/art/achievementArt';
import { TrophyMedal } from '@/components/art/TrophyMedal';
import { Async, Card, Field, hasIcon, Icon, Pill, ProgressBar, Row, Screen, Section, Segmented, T, type IconName } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';
import { trMaybe } from '@/lib/i18n';

const CATEGORY: Record<string, string> = { journey: 'The journey', craft: 'Craft', measure: 'Measure', fellowship: 'Fellowship', legacy: 'Legacy', mind: 'Mind' };

export default function Achievements() {
  const achievements = useAchievements();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'owned'>('all');
  return (
    <Screen title="Achievements" back refreshing={achievements.isRefetching} onRefresh={() => void achievements.refetch()}>
      <Field label="Search achievements" value={query} onChangeText={setQuery} placeholder={trMaybe('Search by name or category')} autoCorrect={false} returnKeyType="search" style={{ marginTop: space.md }} />
      <View style={{ marginBottom: space.md }}>
        <Segmented<'all' | 'owned'> value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'owned', label: 'Owned only' }]} />
      </View>
      <Async query={achievements}>
        {({ items, unlocked, total }) => (
          <>
            <Card>
              <Row style={{ justifyContent: 'space-between', marginBottom: space.sm }}>
                <T variant="heading">{unlocked} of {total} unlocked</T>
                <T variant="small">{Math.round((unlocked / Math.max(1, total)) * 100)}%</T>
              </Row>
              <ProgressBar value={unlocked} max={total} />
              <T variant="tiny" style={{ marginTop: space.sm }}>They count what you have done, and nothing is taken back for time away. Streak medals count your best run ever.</T>
            </Card>
            {Object.keys(CATEGORY).map((category) => {
              const needle = query.trim().toLowerCase();
              const list = items.filter((a) => a.category === category && (filter === 'all' || !!a.unlockedAt) && (!needle || `${a.title} ${a.description} ${CATEGORY[category]}`.toLowerCase().includes(needle)));
              if (list.length === 0) return null;
              return (
                <Section key={category} title={CATEGORY[category]!}>
                  {list.map((a) => {
                    const icon: IconName = hasIcon(a.icon) ? a.icon : 'trophy';
                    const done = !!a.unlockedAt;
                    return (
                      <Card key={a.key} style={{ marginBottom: space.sm, opacity: done || ACHIEVEMENT_ART[a.key] ? 1 : 0.55 }} accent={done ? colors.goldDeep : undefined}>
                        <Row>
                          {ACHIEVEMENT_ART[a.key] ? (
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
                  })}
                </Section>
              );
            })}
          </>
        )}
      </Async>
    </Screen>
  );
}
