import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Overview } from '@/api/types';
import { Card, EmptyState, Row, Segmented, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { AttributeBar } from './index';

type Layer = 'core' | 'specialization' | 'lifestyle' | 'mind';

/** Attribute bars by layer (physical, discipline, lifestyle). Each bar opens its attribute page. */
export function AttributesPanel({ overview: o }: { overview: Overview }) {
  const [layer, setLayer] = useState<Layer>('core');
  const attributes = o.attributes.filter((a) => a.layer === layer);
  const groups = layer === 'specialization' ? o.power.specializations.map((s) => ({ key: s.disciplineKey, name: s.name, power: s.power, items: attributes.filter((a) => a.disciplineKey === s.disciplineKey) })) : null;
  return (
    <>
    <Segmented<Layer> value={layer} onChange={setLayer} options={[{ value: 'core', label: 'Physical' }, { value: 'specialization', label: 'Discipline' }, { value: 'lifestyle', label: 'Lifestyle' }, { value: 'mind', label: 'Mind' }]} />
    <T variant="tiny" style={{ marginTop: space.sm, marginBottom: space.sm }}>
      {layer === 'core' ? 'General capacities, measured the same way whatever your sport. The bar is where you are now; the tick is your peak.' : layer === 'specialization' ? 'Qualities of the disciplines you practise. Each discipline has its own power.' : layer === 'lifestyle' ? 'Consistency of habits. These are not athletic measurements, and rest counts in your favour.' : 'Puzzles solved in the app. Harder puzzles count for more. Not part of your power.'}
    </T>
    {groups ? (
      groups.length === 0 ? (
        <Card><EmptyState icon="compass" title="No discipline yet" body="Log an activity or add a discipline in your profile, and its attributes appear here." action="Edit disciplines" onAction={() => router.push('/profile/edit')} /></Card>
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
            <AttributeBar attribute={a} color={layer === 'lifestyle' ? colors.success : layer === 'mind' ? colors.lume : colors.gold} onPress={() => router.push(`/attributes/${a.key}`)} />
          </View>
        ))}
      </Card>
    )}
  
    </>
  );
}
