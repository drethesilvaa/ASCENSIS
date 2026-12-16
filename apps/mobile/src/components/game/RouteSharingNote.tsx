import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useApiMutation, useMe } from '@/api/hooks';
import { Button, Row, T } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { colors, space } from '@/theme';
import { dialog } from '@/lib/dialog';

/**
 * Under the athlete's own route map: says who can see the route and, when route maps are
 * not shared, turns sharing on in place (after a confirmation) instead of sending them
 * to dig through Privacy.
 */
export function RouteSharingNote() {
  const me = useMe();
  const save = useApiMutation<Record<string, unknown>>((body) => ({ path: '/me/profile', method: 'PATCH', body }));
  const [error, setError] = useState<string | null>(null);
  const shared = me.data?.profile.publicActivityRoutes;
  const openPrivacy = () => router.push('/settings/privacy');

  const turnOn = () => {
    dialog.alert(
      tr('Share route maps with friends?'),
      tr('Accepted friends will see the GPS route of your sessions, and the pitch heat map of football and rugby. The first and last 200 m of a route are always cut off so your start and finish stay private. You can turn this off in Privacy.'),
      [
        { text: tr('Cancel'), style: 'cancel' },
        {
          text: tr('Share routes'),
          onPress: () => {
            setError(null);
            save.mutate({ publicActivityRoutes: true }, { onError: (e) => setError(errorMessage(e)) });
          },
        },
      ],
    );
  };

  if (shared === undefined) {
    return <T variant="tiny" style={{ marginTop: space.sm }}>{tr('Only you see the full route. Friends see it only if you share routes in Privacy, with the first and last 200 m cut off.')}</T>;
  }

  if (me.data?.profile.publicSessionDetails === false) {
    return (
      <T variant="tiny" style={{ marginTop: space.sm }}>
        {tr('You share only a summary of your sessions, so friends do not see this route. ')}
        <T variant="tiny" color={colors.gold} onPress={openPrivacy} accessibilityRole="link">{tr('Privacy settings')}</T>
      </T>
    );
  }

  // Routes reach friends through recent activities, so both have to be on.
  if (shared && me.data?.profile.publicRecentActivities === false) {
    return (
      <T variant="tiny" style={{ marginTop: space.sm }}>
        {tr('Route maps are shared, but your recent activities are hidden, so friends do not see this route. ')}
        <T variant="tiny" color={colors.gold} onPress={openPrivacy} accessibilityRole="link">{tr('Privacy settings')}</T>
      </T>
    );
  }

  if (shared) {
    return (
      <T variant="tiny" style={{ marginTop: space.sm }}>
        {tr('Friends see this route without the first and last 200 m. ')}
        <T variant="tiny" color={colors.gold} onPress={openPrivacy} accessibilityRole="link">{tr('Privacy settings')}</T>
      </T>
    );
  }

  return (
    <View style={{ marginTop: space.sm }}>
      <T variant="tiny">{tr('Only you can see this route. Friends see your routes only when route maps are shared, with the first and last 200 m cut off.')}</T>
      <Row gap={space.sm} style={{ marginTop: space.sm, flexWrap: 'wrap' }}>
        <Button small variant="secondary" icon="share" label={tr('Share route maps')} loading={save.isPending} onPress={turnOn} />
        <Button small variant="ghost" label={tr('Privacy settings')} onPress={openPrivacy} />
      </Row>
      {error ? <T variant="tiny" color={colors.danger} style={{ marginTop: space.xs }}>{error}</T> : null}
    </View>
  );
}
