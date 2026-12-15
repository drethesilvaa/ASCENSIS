import { errorMessage } from '@/api/client';
import { type FeatureSwitchRow, useFeatureSwitches, useSetFeatureSwitch } from '@/api/staff';
import { Async, Button, Card, Notice, Pill, Row, Screen, T } from '@/components/ui';
import { colors, space } from '@/theme';
import { dialog } from '@/lib/dialog';

const LABEL: Record<string, string> = {
  coach: 'Coaching', organisations: 'Organisations and clubs', maintenance: 'Maintenance (whole app)', read_only: 'Read-only (no writes)', registration: 'New sign-ups',
  quest_claims: 'Quest claims', leaderboards: 'Leaderboards', guilds: 'Guilds', rivalries: 'Rivalries', challenges: 'Challenges', games: 'Games', imports: 'Imports', health_sync: 'Health sync', photo_uploads: 'Photo uploads',
};
// The two the admin asked for first, then the rest.
const FIRST = ['coach', 'organisations'];

export default function StaffFeatures() {
  const query = useFeatureSwitches();
  const set = useSetFeatureSwitch();
  const toggle = (f: FeatureSwitchRow) => {
    const apply = () => set.mutate({ key: f.key, enabled: !f.enabled });
    if (!f.enabled) return apply();
    dialog.alert(`Turn off ${LABEL[f.key] ?? f.key}?`, 'Nobody except staff can use it until you turn it back on. Takes effect within about 15 seconds.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Turn off', style: 'destructive', onPress: apply },
    ]);
  };
  return (
    <Screen title="Feature switches" subtitle="Pause an area for everyone" back refreshing={query.isRefetching} onRefresh={() => void query.refetch()}>
      <Notice>Staff accounts are never blocked, so you can still check the app and turn a switch back on.</Notice>
      {set.error ? <Notice tone="danger">{errorMessage(set.error)}</Notice> : null}
      <Async query={query}>
        {(data) => (
          <>
            {[...data.features].sort((a, b) => (FIRST.indexOf(a.key) + 1 || 99) - (FIRST.indexOf(b.key) + 1 || 99)).map((f) => (
              <Card key={f.key} style={{ marginTop: space.md }}>
                <Row gap={space.md} align="center" style={{ justifyContent: 'space-between' }}>
                  <T variant="heading">{LABEL[f.key] ?? f.key}</T>
                  <Pill label={f.enabled ? 'On' : 'Off'} color={f.enabled ? colors.gold : undefined} />
                </Row>
                <Button label={f.enabled ? 'Turn off' : 'Turn on'} small variant="secondary" loading={set.isPending && set.variables?.key === f.key} onPress={() => toggle(f)} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
              </Card>
            ))}
          </>
        )}
      </Async>
    </Screen>
  );
}
