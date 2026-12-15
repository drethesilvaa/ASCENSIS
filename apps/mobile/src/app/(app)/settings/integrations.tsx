import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useBulkClassify, useClassificationReview, useHealthStatus, useSetHealthReview } from '@/api/hooks';
import { DetectedBanner } from '@/components/game/DetectedBanner';
import { Async, Button, Card, Icon, ListItem, Loading, Notice, Pill, Row, Screen, Section, T, Toggle } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { formatClock, relativeTime, sourceLabel } from '@/lib/format';
import { healthProvider } from '@/services/health/provider';
import { track } from '@/services/monitoring';
import { cancelBackgroundHealthSync, scheduleBackgroundHealthSync } from '@/services/health/backgroundSync';
import { syncHealth, type SyncSummary } from '@/services/health/sync';
import type { HealthAvailability } from '@/services/health/types';
import { colors, space } from '@/theme';
import { dialog } from '@/lib/dialog';

export default function Integrations() {
  const { t } = useT();
  const status = useHealthStatus();
  const review = useClassificationReview();
  const bulkClassify = useBulkClassify();
  const setReview = useSetHealthReview(healthProvider.key ?? 'apple_health');
  const [availability, setAvailability] = useState<HealthAvailability | null>(null);
  const [busy, setBusy] = useState<'connect' | 'sync' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<SyncSummary | null>(null);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const disconnect = useApiMutation<boolean, { removed: number }>((purge) => ({ path: `/integrations/health/${healthProvider.key}`, method: 'DELETE', query: { purge } }));
  const markConnected = useApiMutation<string[]>((scopes) => ({ path: `/integrations/health/${healthProvider.key}`, method: 'PUT', body: { status: 'connected', scopes } }));

  useEffect(() => {
    void healthProvider.availability().then(setAvailability);
  }, []);

  const connection = status.data?.connections.find((c) => c.provider === healthProvider.key);
  const connected = connection?.status === 'connected';

  const classifyAllAsPadel = () => {
    const items = review.data ?? [];
    if (!items.length) return;
    dialog.alert(t('a.health.classifyTitle'), `${t('a.health.classifyBody', { count: items.length })}\n\n${t('a.health.classifyWarning')}`, [
      { text: t('a.common.cancel'), style: 'cancel' },
      { text: t('a.health.classifyPadel'), onPress: () => bulkClassify.mutate({ activityIds: items.map((item) => item.id), typeKey: 'padel' }, { onSuccess: () => void review.refetch() }) },
    ]);
  };

  const sync = async () => {
    setBusy('sync');
    setError(null);
    try {
      setSummary(await syncHealth(connection?.lastSyncAt ?? null));
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(null);
  };

  const syncHistory = async () => {
    setBusy('sync');
    setError(null);
    try {
      setSummary(await syncHealth(connection?.lastSyncAt ?? null, true));
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(null);
  };

  // Connections made before route maps existed never asked for route access.
  const routeScopes = ['HKWorkoutRouteTypeIdentifier', 'ExerciseRoute'];
  const routesAsked = (connection?.scopes ?? []).some((scope) => routeScopes.includes(scope));
  const allowRoutes = async () => {
    setBusy('connect');
    setError(null);
    try {
      const { granted, scopes } = await healthProvider.requestPermissions();
      if (granted) {
        await markConnected.mutateAsync(scopes);
        setBusy('sync');
        // Re-read the last 30 days so sessions already imported get their routes.
        setSummary(await syncHealth(connection?.lastSyncAt ?? null, true));
      }
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(null);
  };

  const connect = async () => {
    setBusy('connect');
    setError(null);
    try {
      const { granted, scopes } = await healthProvider.requestPermissions();
      if (!granted) {
        setError(`Ascensis was not given access. You can allow it in ${healthProvider.name} and try again.`);
      } else {
        await markConnected.mutateAsync(scopes);
        if (healthProvider.key) track('health_connected', { provider: healthProvider.key });
        void scheduleBackgroundHealthSync();
        setBusy('sync');
        setSummary(await syncHealth(connection?.lastSyncAt ?? null));
      }
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(null);
  };

  return (
    <Screen title="Health data" subtitle="Let your watch and health apps do the logging." back refreshing={status.isRefetching} onRefresh={() => void status.refetch()}>
      <DetectedBanner />
      {review.data?.length ? (
        <Card accent={colors.warning} style={{ marginBottom: space.md }}>
          <Row align="flex-start">
            <Icon name="flag" color={colors.warning} />
            <View style={{ flex: 1 }}>
              <T variant="heading">{t('a.health.classifyTitle')}</T>
              <T variant="small">{t('a.health.classifyBody', { count: review.data.length })}</T>
            </View>
          </Row>
          <View style={{ marginTop: space.sm }}>
            {review.data.slice(0, 5).map((item) => (
              <Row key={item.id} style={{ justifyContent: 'space-between', paddingVertical: space.xs }}>
                <View style={{ flex: 1 }}>
                  <T variant="body">{relativeTime(item.startedAt)}</T>
                  <T variant="tiny">{formatClock(item.durationSec)} · {item.sourceApp ?? sourceLabel[item.source] ?? item.source}</T>
                </View>
                <Button label={t('a.health.review')} variant="ghost" small onPress={() => router.push(`/activities/${item.id}`)} />
              </Row>
            ))}
          </View>
          <Row style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
            <Button label={t('a.health.classifyPadel')} variant="secondary" small loading={bulkClassify.isPending} onPress={classifyAllAsPadel} />
            {review.data.length > 5 ? <T variant="tiny" style={{ alignSelf: 'center', marginLeft: space.sm }}>{t('a.health.moreToReview', { count: review.data.length - 5 })}</T> : null}
          </Row>
        </Card>
      ) : null}
      {availability === null ? <Loading label="Checking this device…" /> : (
        <Card accent={connected && availability.available ? colors.success : undefined}>
          <Row align="flex-start">
            <Icon name="heart" color={availability.available ? colors.gold : colors.textFaint} />
            <View style={{ flex: 1 }}>
              <T variant="heading">{healthProvider.name}</T>
              <View style={{ marginTop: space.xs }}>
                <Pill label={!availability.available ? 'Not available here' : connected ? 'Connected' : 'Not connected'} color={!availability.available ? colors.textMuted : connected ? colors.success : colors.warning} />
              </View>
            </View>
          </Row>

          {!availability.available ? (
            <T variant="small" style={{ marginTop: space.md }}>{availability.reason}</T>
          ) : (
            <>
              <T variant="small" style={{ marginTop: space.md }}>Ascensis reads: {healthProvider.reads.join(', ').toLowerCase()}. {Platform.OS === 'android' ? `It writes to ${healthProvider.name} only the workouts your Wear OS watch records with Ascensis.` : `It never writes to ${healthProvider.name}.`}</T>
              {error ? <View style={{ marginTop: space.md }}><Notice tone="danger">{error}</Notice></View> : null}
              {summary ? (
                <View style={{ marginTop: space.md }}>
                  <Notice tone="success" title="Sync complete">
                    {`${summary.imported + summary.samplesImported} new · ` +
                      (summary.detected ? `${summary.detected} waiting for your review · ` : '') +
                      `${summary.alreadyImported} already imported · ${summary.duplicates} matched a session already on file` +
                      (summary.enriched ? ` · ${summary.enriched} ${summary.enriched === 1 ? 'session' : 'sessions'} filled in with heart rate, climb or route` : '') +
                      (summary.updated ? ` · ${summary.updated} step ${summary.updated === 1 ? 'total' : 'totals'} updated` : '') +
                      (summary.flagged ? ` · ${summary.flagged} held for review` : '') +
                      (summary.rejected ? ` · ${summary.rejected} rejected as implausible` : '')}
                  </Notice>
                </View>
              ) : null}
              {connection?.lastSyncAt ? <T variant="tiny" style={{ marginTop: space.sm }}>Last synced {relativeTime(connection.lastSyncAt)}</T> : null}
              {connection?.lastError ? <Notice tone="danger" title="Last sync failed">{connection.lastError}</Notice> : null}
              {connected ? (
                <View style={{ marginTop: space.sm }}>
                  <Toggle
                    label={t('a.detected.setting')}
                    description={t('a.detected.settingBody')}
                    value={connection?.reviewImports ?? true}
                    onChange={(value) => setReview.mutate(value)}
                  />
                  {setReview.error ? <Notice tone="danger">{errorMessage(setReview.error)}</Notice> : null}
                </View>
              ) : null}
              {connected && !routesAsked ? (
                <View style={{ marginTop: space.md }}>
                  <Notice title="See maps of your runs">
                    <View>
                      <T variant="small" color={colors.text}>Allow access to workout routes and runs, rides and walks from Strava, your watch or other apps will show their map. Only you see full routes.</T>
                      <Button label="Allow route access" icon="compass" variant="secondary" small loading={busy !== null} onPress={() => void allowRoutes()} style={{ marginTop: space.sm, alignSelf: 'flex-start' }} />
                    </View>
                  </Notice>
                </View>
              ) : null}
              <Row style={{ marginTop: space.md, flexWrap: 'wrap' }}>
                {connected ? (
                  <>
                    <Button label="Sync now" icon="refresh" small loading={busy === 'sync'} onPress={() => void sync()} />
                    <Button label="Sync last 30 days" variant="secondary" small loading={busy === 'sync'} onPress={() => void syncHistory()} />
                  </>
                ) : (
                  <Button label={`Connect ${healthProvider.name}`} small loading={busy !== null} onPress={() => void connect()} />
                )}
                {connected ? <Button label="Review access" variant="ghost" small loading={busy === 'connect'} onPress={() => (healthProvider.openSettings ? healthProvider.openSettings() : void connect())} /> : null}
              </Row>
            </>
          )}
        </Card>
      )}

      {Platform.OS === 'android' ? (
        <Card style={{ marginTop: space.md, paddingVertical: space.sm }}>
          <ListItem icon="link" title="Get your workouts in" detail="With or without a watch: set up and check" onPress={() => router.push('/settings/health-setup')} />
        </Card>
      ) : null}

      <Section title="How imported data is treated">
        <Card>
          {[
            ['Same rules as manual entries', 'Every imported record passes the same plausibility checks. Impossible values are rejected; unusual ones are held for review.'],
            ['Never counted twice', 'A record already imported is skipped. A workout that matches one you logged by hand is kept for reference but not counted.'],
            ['Device evidence, not a verified result', 'Imported measurements count for more than a typed-in estimate and less than a standardized test. They never count as verified.'],
            ['Always attributed', 'Each imported activity shows the app and device it came from.'],
          ].map(([title, body]) => (
            <Row key={title} align="flex-start" style={{ paddingVertical: space.sm }}>
              <Icon name="check" size={16} color={colors.success} />
              <View style={{ flex: 1 }}><T variant="bodyStrong">{title}</T><T variant="small">{body}</T></View>
            </Row>
          ))}
        </Card>
      </Section>

      <Async query={status}>
        {(s) => (
          <>
            {s.importedCounts.length > 0 ? (
              <Section title="Imported so far">
                <Card style={{ paddingVertical: space.sm }}>
                  {s.importedCounts.map((c) => <Row key={c.source} style={{ paddingVertical: space.sm, justifyContent: 'space-between' }}><T variant="body">{sourceLabel[c.source] ?? c.source}</T><T variant="bodyStrong">{c.count} activities</T></Row>)}
                </Card>
              </Section>
            ) : null}
            {s.recentSyncs.length > 0 ? (
              <Section title="Recent syncs">
                <Card style={{ paddingVertical: space.sm }}>
                  {s.recentSyncs.map((b) => (
                    <View key={b.id} style={{ paddingVertical: space.sm }}>
                      <Row style={{ justifyContent: 'space-between' }}><T variant="body">{sourceLabel[b.provider] ?? b.provider}</T><T variant="tiny">{relativeTime(b.createdAt)}</T></Row>
                      <T variant="tiny">{b.received} read · {b.imported} imported · {b.duplicates} skipped as duplicates{b.flagged ? ` · ${b.flagged} held` : ''}{b.rejected ? ` · ${b.rejected} rejected` : ''}</T>
                    </View>
                  ))}
                </Card>
              </Section>
            ) : null}
            {connection && healthProvider.key ? (
              <Section title="Disconnect">
                <Card accent={confirmPurge ? colors.danger : undefined}>
                  {disconnect.error ? <Notice tone="danger">{errorMessage(disconnect.error)}</Notice> : null}
                  {confirmPurge ? (
                    <>
                      <T variant="small">Remove every activity and measurement imported from {healthProvider.name}? Your XP, attributes and quests are recalculated without them. Anything you logged by hand stays.</T>
                      <Row style={{ marginTop: space.md }}>
                        <Button label="Cancel" variant="ghost" onPress={() => setConfirmPurge(false)} style={{ flex: 1 }} />
                        <Button label="Remove imported data" variant="danger" loading={disconnect.isPending} onPress={() => disconnect.mutate(true, { onSuccess: () => { setConfirmPurge(false); setSummary(null); void cancelBackgroundHealthSync(); } })} style={{ flex: 1 }} />
                      </Row>
                    </>
                  ) : (
                    <>
                      <T variant="small">Stop syncing. You can keep what was imported, or remove it.</T>
                      <Row style={{ marginTop: space.md, flexWrap: 'wrap' }}>
                        {connected ? <Button label="Stop syncing" variant="secondary" small loading={disconnect.isPending} onPress={() => disconnect.mutate(false, { onSuccess: () => void cancelBackgroundHealthSync() })} /> : null}
                        <Button label="Remove imported data…" variant="ghost" small onPress={() => setConfirmPurge(true)} />
                      </Row>
                    </>
                  )}
                </Card>
              </Section>
            ) : null}
          </>
        )}
      </Async>
    </Screen>
  );
}
