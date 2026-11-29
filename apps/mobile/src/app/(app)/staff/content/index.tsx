import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { type ContentKind, useStaffContent } from '@/api/staff';
import { Async, Button, Card, EmptyState, ListItem, Pill, Screen, Segmented } from '@/components/ui';
import { CONTENT_KINDS } from '@/lib/staffContent';
import { colors, space } from '@/theme';

export default function StaffContent() {
  const [kind, setKind] = useState<ContentKind>('quests');
  const spec = CONTENT_KINDS.find((k) => k.kind === kind)!;
  const list = useStaffContent(kind);
  return (
    <Screen title="World content" subtitle="Quests, lore, heroes and realms. Changes reach athletes without an app release." back refreshing={list.isRefetching} onRefresh={() => void list.refetch()}>
      <Segmented<ContentKind> value={kind} onChange={setKind} options={CONTENT_KINDS.map((k) => ({ value: k.kind, label: k.label }))} />
      <Button label={`New ${spec.singular}`} icon="plus" variant="secondary" small onPress={() => router.push({ pathname: '/staff/content/edit', params: { kind } })} style={{ alignSelf: 'flex-start', marginVertical: space.lg }} />
      <Async query={list}>
        {(data) => {
          const rows = data[spec.listKey] ?? [];
          if (!rows.length) return <EmptyState icon="scroll" title={`No ${spec.label.toLowerCase()} yet`} />;
          return (
            <Card style={{ paddingVertical: space.xs }}>
              {rows.map((row) => (
                <ListItem
                  key={row.key}
                  title={spec.title(row)}
                  detail={spec.detail(row)}
                  right={row.active ? undefined : <View><Pill label="Retired" color={colors.textMuted} /></View>}
                  onPress={() => router.push({ pathname: '/staff/content/edit', params: { kind, contentKey: row.key } })}
                />
              ))}
            </Card>
          );
        }}
      </Async>
    </Screen>
  );
}
