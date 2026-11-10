import { getClass, getRace, getRank } from '@ascensis/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useOverview } from '@/api/hooks';
import { Portrait } from '@/components/art/Portrait';
import { AttributeBar, RankBadge, Stat } from '@/components/game';
import { Async, Button, Card, EmptyState, Icon, ListItem, Pill, Row, Screen, Section, Segmented, T } from '@/components/ui';
import { colors, space } from '@/theme';

type Layer = 'core' | 'specialization' | 'lifestyle';

export default function Character() {
  const overview = useOverview();
  const [layer, setLayer] = useState<Layer>('core');

  return (
    <Screen bottomInset={space.md} refreshing={overview.isRefetching} onRefresh={() => void overview.refetch()} glow={getRace(overview.data?.character.raceKey ?? 'human')?.palette.glow}>
      <Async query={overview}>
        {(o) => {
          const race = getRace(o.character.raceKey);
          const cls = o.character.classKey ? getClass(o.character.classKey) : null;
          const attributes = o.attributes.filter((a) => a.layer === layer);
          const groups = layer === 'specialization' ? o.power.specializations.map((s) => ({ key: s.disciplineKey, name: s.name, power: s.power, items: attributes.filter((a) => a.disciplineKey === s.disciplineKey) })) : null;
          const unlockedClasses = o.classes.filter((c) => c.unlocked);
          const evolvable = o.evolutions.filter((e) => e.eligible);

          return (
            <>
              <Card style={styles.identityCard}>
                <View style={styles.identityArt}>
                  <Portrait appearance={o.character.appearance} raceKey={o.character.raceKey} size={230} />
                  <T variant="label" color={colors.textMuted} style={styles.formLabel}>CURRENT FORM</T>
                </View>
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

              {evolvable.length > 0 ? <Button label={`Evolve — ${evolvable.map((e) => e.name).join(' / ')}`} icon="flame" onPress={() => router.push('/evolution')} style={{ marginTop: space.md }} /> : null}

              <Section title="Attributes">
                <Segmented<Layer> value={layer} onChange={setLayer} options={[{ value: 'core', label: 'Physical' }, { value: 'specialization', label: 'Discipline' }, { value: 'lifestyle', label: 'Lifestyle' }]} />
                <T variant="tiny" style={{ marginTop: space.sm, marginBottom: space.sm }}>
                  {layer === 'core' ? 'General capacities, measured the same way whatever your sport. The bar is where you are now; the tick is your peak.' : layer === 'specialization' ? 'Qualities of the disciplines you practise. Each discipline has its own power.' : 'Consistency of habits. These are not athletic measurements, and rest counts in your favour.'}
                </T>
                {groups ? (
                  groups.length === 0 ? (
                    <Card><EmptyState icon="compass" title="No discipline yet" body="Log an activity or add a discipline in your profile, and its attributes appear here." action="Edit disciplines" onAction={() => router.push('/profile')} /></Card>
                  ) : (
                    groups.map((g) => (
                      <Card key={g.key} style={{ marginBottom: space.md, paddingVertical: space.sm }}>
                        <Row style={{ justifyContent: 'space-between', paddingTop: space.sm }}>
                          <T variant="heading">{g.name}</T>
                          <T variant="numberSmall" color={colors.gold}>{g.power}</T>
                        </Row>
                        {g.items.map((a) => <AttributeBar key={a.key} attribute={a} color={colors.lume} onPress={() => router.push(`/attributes/${a.key}`)} />)}
                      </Card>
                    ))
                  )
                ) : (
                  <Card style={{ paddingVertical: space.xs }}>
                    {attributes.map((a, i) => (
                      <View key={a.key} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line } : null}>
                        <AttributeBar attribute={a} color={layer === 'lifestyle' ? colors.success : colors.gold} onPress={() => router.push(`/attributes/${a.key}`)} />
                      </View>
                    ))}
                  </Card>
                )}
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
                  <ListItem icon="flame" title="Evolution" detail={`${race?.name} · ${race?.aspect}`} onPress={() => router.push('/evolution')} />
                  <ListItem icon="ruler" title="Assessments" detail="Standardized tests that establish your attributes." onPress={() => router.push('/assessments')} />
                  <ListItem icon="crest" title="Milestones" detail="Belts, competitions and certifications." onPress={() => router.push('/milestones')} />
                  <ListItem icon="bolt" title="Personal records" onPress={() => router.push('/records')} />
                  <ListItem icon="clock" title="Why my numbers changed" detail="Every calculation, explained." onPress={() => router.push('/history')} />
                  <ListItem icon="edit" title="Appearance and title" onPress={() => router.push('/appearance')} />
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
  stats: { flexDirection: 'row' },
  identityCard: { padding: 0, overflow: 'hidden' },
  identityArt: { minHeight: 250, backgroundColor: colors.surfaceSunken, alignItems: 'center', justifyContent: 'flex-end', position: 'relative' },
  formLabel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    backgroundColor: 'rgba(12,12,14,0.82)',
  },
  identityCopy: { padding: space.lg },
});
