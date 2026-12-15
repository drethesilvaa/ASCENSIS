import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useHealthStatus } from '@/api/hooks';
import type { ActivityDetail } from '@/api/types';
import { Button, Notice, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { healthProvider } from '@/services/health/provider';
import { syncHealth } from '@/services/health/sync';
import { colors, space } from '@/theme';

/** Under this a watch has rarely had time to read a pulse. */
export const HEART_RATE_WARMUP_SEC = 60;

/** A session the Ascensis watch app recorded and brought in through the health platform, with no heart rate. */
export function heartRateMissing(a: ActivityDetail): boolean {
  return !a.metrics?.avgHeartRate
    && !!healthProvider.heartRateAccess
    && a.source === healthProvider.key
    && !!a.sourceApp?.toLowerCase().includes('ascensis');
}

/**
 * Says why a watch session has no heart rate: access to heart rate is off (with a button to
 * allow it), the session was too short for the sensor, or the watch simply recorded none.
 */
export function HeartRateMissingNotice({ activity, onLoaded }: { activity: ActivityDetail; onLoaded: () => void }) {
  const { t } = useT();
  const status = useHealthStatus();
  const markConnected = useApiMutation<string[]>((scopes) => ({ path: `/integrations/health/${healthProvider.key}`, method: 'PUT', body: { status: 'connected', scopes } }));
  const [access, setAccess] = useState<{ read: boolean; write: boolean } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void healthProvider.heartRateAccess?.().then(setAccess);
  }, []);

  const connection = status.data?.connections.find((c) => c.provider === healthProvider.key);
  if (access === undefined || access === null || connection?.status !== 'connected') return null;
  const denied = !access.read || !access.write;
  const short = activity.durationSec < HEART_RATE_WARMUP_SEC;
  const provider = healthProvider.name;

  const allow = async () => {
    setBusy(true);
    setError(null);
    try {
      const { granted, scopes } = await healthProvider.requestPermissions();
      if (granted) await markConnected.mutateAsync(scopes);
      const now = (await healthProvider.heartRateAccess?.()) ?? null;
      setAccess(now);
      // Health Connect stops showing its dialog after repeated refusals: send the athlete to its settings.
      if (now && (!now.read || !now.write)) healthProvider.openSettings?.();
      else await syncHealth(connection.lastSyncAt, false, new Date(activity.startedAt)).then(onLoaded);
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  };

  return (
    <View style={{ marginTop: space.md }}>
      <Notice tone="info" title={t('a.act.hrMissingTitle')}>
        <View>
          <T variant="small" color={colors.text}>{denied ? t('a.act.hrMissingDenied', { provider }) : short ? t('a.act.hrMissingShort') : t('a.act.hrMissingNone')}</T>
          {error ? <T variant="small" color={colors.danger} style={{ marginTop: space.xs }}>{error}</T> : null}
        </View>
      </Notice>
      {denied ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm }}>
          <Button label={t('a.act.hrAllow')} icon="heart" variant="secondary" small loading={busy} onPress={() => void allow()} />
        </View>
      ) : null}
    </View>
  );
}
