import { useState } from 'react';
import { View } from 'react-native';
import { useLore } from '@/api/hooks';
import { Async, Card, Icon, Row, Screen, Section, T } from '@/components/ui';
import { colors, space } from '@/theme';

const KIND: Record<string, string> = { chapter: 'Your story', codex: 'Codex', character: 'Figures', event: 'Events' };

export default function Lore() {
  const lore = useLore();
  const [open, setOpen] = useState<string | null>(null);

  return (
    <Screen title="Codex" subtitle="The story so far. New chapters open as you climb." back refreshing={lore.isRefetching} onRefresh={() => void lore.refetch()}>
      <Async query={lore}>
        {({ entries }) => (
          <>
            {Object.keys(KIND).map((kind, i) => {
              const list = entries.filter((e) => e.kind === kind);
              if (list.length === 0) return null;
              return (
                <Section key={kind} title={KIND[kind]!} style={i === 0 ? { marginTop: 0 } : undefined}>
                  {list.map((e) => {
                    const expanded = open === e.key && !e.locked;
                    return (
                      <Card key={e.key} onPress={e.locked ? undefined : () => setOpen(expanded ? null : e.key)} style={{ marginBottom: space.sm, opacity: e.locked ? 0.55 : 1 }} label={e.title}>
                        <Row>
                          <Icon name={e.locked ? 'lock' : 'book'} size={18} color={e.locked ? colors.textFaint : colors.gold} />
                          <View style={{ flex: 1 }}>
                            {e.subtitle ? <T variant="label" color={colors.gold}>{e.subtitle}</T> : null}
                            <T variant="heading">{e.title}</T>
                            {e.locked ? <T variant="tiny">{e.requirements.join(' · ')}</T> : null}
                          </View>
                          {!e.locked ? <Icon name={expanded ? 'chevronDown' : 'chevronRight'} size={16} color={colors.textFaint} /> : null}
                        </Row>
                        {expanded && e.body ? e.body.split('\n\n').map((p, k) => <T key={k} variant="lore" style={{ marginTop: space.md }}>{p}</T>) : null}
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
