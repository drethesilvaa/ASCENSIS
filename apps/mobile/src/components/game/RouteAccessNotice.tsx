import { ROUTE_ACTIVITY_TYPES } from '@ascensis/engine';
import { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useHealthStatus } from '@/api/hooks';
import type { ActivityDetail } from '@/api/types';
import { Button, Notice, T } from '@/components/ui';
import { useT } from '@/lib/i18n';
import { healthProvider } from '@/services/health/provider';
import { syncHealth } from '@/services/health/sync';
import { colors, space } from '@/theme';

const ROUTE_SCOPES = ['HKWorkoutRouteTypeIdentifier', 'ExerciseRoute'];

/** An imported outdoor session that should have a route, from this device's health platform, but has none. */
export function routeCouldShow(a: ActivityDetail): boolean {
  const m = a.metrics ?? {};
  return !a.route
    && ROUTE_ACTIVITY_TYPES.includes(a.typeKey)
    && !(a as { indoor?: boolean }).indoor
    && !!m.distanceKm && m.distanceKm > 0
    && !!healthProvider.key && a.source === healthProvider.key;
}

/**
 * On a run (or ride, walk…) imported without its route: explain that the
 * map needs route access, let the athlete allow it, then re-read the health
 * store from the session's day so the route attaches to it. Android can say
 * whether access is off; Apple Health cannot, so there the wording is hedged.
 */
export function RouteAccessNotice({ activity, onLoaded }: { activity: ActivityDetail; onLoaded: () => void }) {
  const { t } = useT();
  const status = useHealthStatus();
  const markConnected = useApiMutation<string[]>((scopes) => ({ path: `/integrations/health/${healthProvider.key}`, method: 'PUT', body: { status: 'connected', scopes } }));
  const [access, setAccess] = useState<'granted' | 'denied' | 'unknown' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stillMissing, setStillMissing] = useState(false);

  useEffect(() => {
    void (healthProvider.routeAccess?.() ?? Promise.resolve('unknown' as const)).then(setAccess);
  }, []);

  const connection = status.data?.connections.find((c) => c.provider === healthProvider.key);
  // Android says when access is on: a session without a route then simply has none.
  if (access === null || access === 'granted' || connection?.status !== 'connected') return null;
  const routesAsked = (connection.scopes ?? []).some((scope) => ROUTE_SCOPES.includes(scope));
  const provider = healthProvider.name;

  const load = async () => {
    setBusy(true);
    setError(null);
    try {
      await syncHealth(connection.lastSyncAt, false, new Date(activity.startedAt));
      onLoaded();
      setStillMissing(true);
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  };

  const allow = async () => {
    setBusy(true);
    setError(null);
    try {
      const { granted, scopes } = await healthProvider.requestPermissions();
      if (granted) await markConnected.mutateAsync(scopes);
      const now = (await healthProvider.routeAccess?.()) ?? 'unknown';
      setAccess(now);
      // Health Connect stops showing its dialog after repeated refusals: send the athlete to its settings.
      if (now === 'denied') {
        healthProvider.openSettings?.();
        setBusy(false);
        return;
      }
      setBusy(false);
      await load();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  // On iOS the permission sheet only appears for data never asked about; once routes were asked, the switch lives in the Health app.
  const iosAlreadyAsked = Platform.OS === 'ios' && routesAsked;

  return (
    <View style={{ marginTop: space.md }}>
      <Notice tone="info" title={t('a.act.routeMissingTitle')}>
        <View>
          <T variant="small" color={colors.text}>{t(access === 'denied' ? 'a.act.routeMissingDenied' : 'a.act.routeMissingUnknown', { provider })}</T>
          {iosAlreadyAsked ? <T variant="small" color={colors.text} style={{ marginTop: space.xs }}>{t('a.act.routeIosSteps')}</T> : null}
          {stillMissing ? <T variant="small" color={colors.textMuted} style={{ marginTop: space.xs }}>{t('a.act.routeStillMissing')}</T> : null}
          {error ? <T variant="small" color={colors.danger} style={{ marginTop: space.xs }}>{error}</T> : null}
        </View>
      </Notice>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.sm }}>
        {iosAlreadyAsked ? (
          <Button label={t('a.act.routeOpenHealth')} icon="link" variant="secondary" small onPress={() => void Linking.openURL('x-apple-health://')} />
        ) : (
          <Button label={t('a.act.routeAllow')} icon="compass" variant="secondary" small loading={busy} onPress={() => void allow()} />
        )}
        {iosAlreadyAsked || access === 'unknown' ? <Button label={t('a.act.routeLoad')} variant="ghost" small loading={busy} onPress={() => void load()} /> : null}
      </View>
    </View>
  );
}
