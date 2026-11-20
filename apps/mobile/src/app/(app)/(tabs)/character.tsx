import { getClass, getRace, getRank } from '@ascensis/engine';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useOverview } from '@/api/hooks';
import { EvolutionCard, RankBadge, Stat } from '@/components/game';
import { copy } from '@/edition';
import { Async, Card, Icon, ListItem, Pill, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';


export default function Character() {
  const overview = useOverview();

  return (
    <Screen bottomInset={space.md} refreshing={overview.isRefetching} onRefresh={() => void overview.refetch()} glow={getRace(overview.data?.character.raceKey ?? 'human')?.palette.glow}>
      <Async query={overview}>
        {(o) => {
          const race = getRace(o.character.raceKey);
          const cls = o.character.classKey ? getClass(o.character.classKey) : null;
          const unlockedClasses = o.classes.filter((c) => c.unlocked);

          return (
            <>
              <Card style={styles.identityCard}>
                <View style={styles.identityCopy}>
                  <T variant="display">{o.character.name}</T>
                  {o.character.title ? <T variant="lore">{o.character.title}</T> : null}
                  <Row gap={space.sm} style={{ marginTop: space.md, flexWrap: 'wrap' }}>
                    <Pill label={race?.name ?? 'Human'} color={race?.palette.primary} icon="flame" />
                    <Pill label={cls?.name ?? 'No class yet'} color={cls?.color ?? colors.textFaint} icon="sword" />
                    <Pill label={`Level ${o.level.level}`} color={colors.gold} />
                  </Row>
                  <T variant="lore" style={{ marginTop: space.md, fontSize: 16, lineHeight: 22 }}>{race?.tagline}</T>
                </View>
              </Card>

              <Card style={{ marginTop: space.lg }} onPress={() => router.push('/power')} label="Power and rank">
                <Row style={{ justifyContent: 'space-between' }}>
                  <RankBadge rankKey={o.character.rankKey} />
                  <Icon name="chevronRight" size={16} color={colors.textFaint} />
                </Row>
                <View style={[styles.stats, { marginTop: space.md }]}>
                  <Stat label="Overall" value={o.power.overall} />
                  <Stat label="Physical" value={o.power.physical} />
                  <Stat label="Potential" value={o.potential.band === 'uncharted' ? '?' : o.potential.score} color={colors.lume} />
                </View>
              </Card>

              <EvolutionCard raceKey={o.character.raceKey} evolutions={o.evolutions} style={{ marginTop: space.md }} />

              <Section title="Attributes">
                <Card style={{ paddingVertical: space.xs }}>
                  <ListItem icon="bolt" title="My attributes" detail={`${o.attributes.filter((a) => a.layer === 'core' && a.current !== null).length} of ${o.attributes.filter((a) => a.layer === 'core').length} physical attributes assessed`} onPress={() => router.push('/attributes')} />
                </Card>
              </Section>

              <Section title="Mastery" >
                {o.disciplineMastery.length === 0 ? (
                  <Card><T variant="small" center>Hours of practice accumulate here, per discipline. They are never lost — not with time, and not if you change sport.</T></Card>
                ) : (
                  <Card style={{ paddingVertical: space.sm }}>
                    {o.disciplineMastery.map((m) => (
                      <Row key={m.disciplineKey} style={{ paddingVertical: space.sm }}>
                        <Icon name="book" size={18} color={colors.textMuted} />
                        <T variant="body" style={{ flex: 1 }}>{m.name}</T>
                        <T variant="small">{Math.round(m.hours)} h</T>
                        <Pill label={m.tier} color={m.hours >= 100 ? colors.gold : colors.textMuted} />
                      </Row>
                    ))}
                  </Card>
                )}
              </Section>

              <Section title="Path">
                <Card style={{ paddingVertical: space.xs }}>
                  <ListItem icon="sword" title="Class" detail={cls ? `${cls.name} — ${cls.tagline}` : unlockedClasses.length ? `${unlockedClasses.length} unlocked. Choose one.` : 'Unlocked by your measured attributes.'} onPress={() => router.push('/classes')} />
                  <ListItem icon="flame" title={copy.evolutionTitle} detail={`${race?.name} · ${race?.aspect}`} onPress={() => router.push('/evolution')} />
                  <ListItem icon="ruler" title="Assessments" detail="Standardized tests that establish your attributes." onPress={() => router.push('/assessments')} />
                  <ListItem icon="crest" title="Milestones" detail="Belts, competitions and certifications." onPress={() => router.push('/milestones')} />
                  <ListItem icon="bolt" title="Personal records" onPress={() => router.push('/records')} />
                  <ListItem icon="flame" title="Progress history" detail="Where your XP came from, and your highlights." onPress={() => router.push('/progress-log')} />
                  <ListItem icon="clock" title="Why my numbers changed" detail="Every calculation, explained." onPress={() => router.push('/history')} />
                </Card>
              </Section>
              <T variant="tiny" center style={{ marginTop: space.lg }}>{getRank(o.character.rankKey)?.lore}</T>
            </>
          );
        }}
      </Async>
    </Screen>
  );
}

const styles = StyleSheet.create({
  guideCard: { minHeight: 108, overflow: 'hidden', marginTop: space.md },
  guideArt: { position: 'absolute', right: -4, bottom: -24 },
  stats: { flexDirection: 'row' },
  identityCard: { padding: 0, overflow: 'hidden' },
  identityCopy: { padding: space.lg },
});
