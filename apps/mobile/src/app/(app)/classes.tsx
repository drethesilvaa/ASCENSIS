import { CLASSES, CORE_ATTRIBUTES, LIFESTYLE_ATTRIBUTES, MIND_ATTRIBUTES } from '@ascensis/engine';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useOverview } from '@/api/hooks';
import { Async, Button, Card, Icon, Notice, Pill, ProgressBar, Row, Screen, T } from '@/components/ui';
import { colors, space } from '@/theme';

const ATTRIBUTE_NAME = new Map([...CORE_ATTRIBUTES, ...LIFESTYLE_ATTRIBUTES, ...MIND_ATTRIBUTES].map((a) => [a.key, a.name]));

export default function Classes() {
  const overview = useOverview();
  const choose = useApiMutation<string>((classKey) => ({ path: '/character/class', method: 'POST', body: { classKey } }));

  return (
    <Screen title="Classes" subtitle="A class is offered when your measured attributes match it. It cannot simply be picked." back refreshing={overview.isRefetching} onRefresh={() => void overview.refetch()}>
      {choose.error ? <Notice tone="danger">{errorMessage(choose.error)}</Notice> : null}
      <Async query={overview}>
        {(o) => (
          <>
            {o.classes.map((affinity) => {
              const def = CLASSES.find((c) => c.key === affinity.classKey)!;
              const mine = o.character.classKey === def.key;
              return (
                <Card key={def.key} style={{ marginBottom: space.md }} accent={mine ? def.color : undefined}>
                  <Row align="flex-start">
                    <Icon name={affinity.unlocked ? 'sword' : 'lock'} color={affinity.unlocked ? def.color : colors.textFaint} />
                    <View style={{ flex: 1 }}>
                      <Row gap={space.sm} style={{ flexWrap: 'wrap' }}>
                        <T variant="heading" color={affinity.unlocked ? def.color : colors.textMuted}>{def.name}</T>
                        <Pill label={def.archetype} color={colors.textMuted} />
                        {mine ? <Pill label="Your class" color={def.color} icon="check" /> : null}
                      </Row>
                      <T variant="lore" style={{ fontSize: 15, lineHeight: 20 }}>{def.tagline}</T>
                    </View>
                    <T variant="numberSmall" color={affinity.unlocked ? def.color : colors.textFaint}>{Math.round(affinity.affinity)}</T>
                  </Row>
                  <T variant="small" style={{ marginTop: space.sm }}>{def.lore}</T>
                  <View style={{ marginTop: space.md }}>
                    <ProgressBar value={affinity.affinity} marker={def.unlockAffinity} color={affinity.unlocked ? def.color : colors.textFaint} />
                    <T variant="tiny" style={{ marginTop: space.xs }}>
                      Affinity {Math.round(affinity.affinity)} of {def.unlockAffinity} needed · built from {affinity.drivers.map((d) => `${ATTRIBUTE_NAME.get(d.attributeKey) ?? d.attributeKey} (${Math.round(d.weight * 100)}%)`).join(', ')}
                    </T>
                  </View>
                  {affinity.unlocked && !mine ? <Button label={`Take up ${def.name}`} variant="secondary" small loading={choose.isPending && choose.variables === def.key} onPress={() => choose.mutate(def.key)} style={{ marginTop: space.md, alignSelf: 'flex-start' }} /> : null}
                </Card>
              );
            })}
            <T variant="tiny" center>A class you hold stays yours even if your attributes change later. You can switch between any you have unlocked.</T>
          </>
        )}
      </Async>
    </Screen>
  );
}
