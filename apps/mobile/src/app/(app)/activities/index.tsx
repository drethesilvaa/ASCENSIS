import { router } from 'expo-router';
import { DetectedBanner } from '@/components/game/DetectedBanner';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useActivities } from '@/api/hooks';
import { ActivityRow } from '@/components/game';
import { Async, Card, EmptyState, Screen, Segmented, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { colors, space } from '@/theme';
import { ProHistoryNotice } from '@/components/billing/ProPaywall';
import { ExportButton } from '@/components/billing/ExportButton';
import { t } from '@/lib/i18n';

type Filter = 'all' | 'fitness' | 'sport' | 'lifestyle';

export default function ActivityHistory() {
  const [filter, setFilter] = useState<Filter>('all');
  const activities = useActivities(filter === 'all' ? {} : { category: filter });

  return (
    <Screen title="Activity history" back refreshing={activities.isRefetching} onRefresh={() => void activities.refetch()}>
      <ProHistoryNotice />
      <DetectedBanner />
      <ExportButton path="/activities/export.csv" label={t('pro.export.csv')} style={{ marginBottom: space.md }} />
      <Segmented<Filter> value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'fitness', label: 'Training' }, { value: 'sport', label: 'Sports' }, { value: 'lifestyle', label: 'Lifestyle' }]} />
      <View style={{ marginTop: space.lg }}>
        <Async query={activities}>
          {(data) => {
            if (data.items.length === 0) {
              return <EmptyState icon="footprint" title="Nothing logged yet" body="Activities you record, by hand or from your health app, appear here." action="Log an activity" onAction={() => router.push('/log')} />;
            }
            // Group by the athlete-local calendar day.
            const days = new Map<string, typeof data.items>();
            for (const a of data.items) days.set(a.localDate, [...(days.get(a.localDate) ?? []), a]);
            return (
              <>
                {[...days].map(([date, items]) => (
                  <View key={date} style={{ marginBottom: space.lg }}>
                    <T variant="label" style={{ marginBottom: space.sm }}>{formatDate(date)}</T>
                    <Card style={{ paddingVertical: space.xs }}>
                      {items.map((a, i) => (
                        <View key={a.id} style={i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line } : null}>
                          <ActivityRow activity={a} showDate={false} />
                        </View>
                      ))}
                    </Card>
                  </View>
                ))}
                {data.nextCursor ? <T variant="tiny" center>Showing your most recent {data.items.length} entries.</T> : null}
              </>
            );
          }}
        </Async>
      </View>
    </Screen>
  );
}
