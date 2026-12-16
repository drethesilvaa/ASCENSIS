import { getActivityType, isPitchSport } from '@ascensis/engine';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import { errorMessage } from '@/api/client';
import { useSaveRoute } from '@/api/routes';
import { Button, T } from '@/components/ui';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';
import { colors } from '@/theme';

/**
 * "Save route" on a session with a GPS route, the athlete's own or a friend's
 * shared one. Once saved it opens the route instead.
 */
export function SaveRouteButton({ activityId, typeKey, startedAt, savedAs, ownerName, style }: {
  activityId: string;
  typeKey: string;
  startedAt: string;
  /** Id of the saved route already made from this session. */
  savedAs?: string | null;
  /** The friend whose run it is, for the default name. */
  ownerName?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const save = useSaveRoute();
  const [savedId, setSavedId] = useState<string | null>(savedAs ?? null);
  const type = tr(getActivityType(typeKey)?.name ?? 'Route');
  const name = ownerName ? tr("{name}'s {type}", { name: ownerName, type: type.toLowerCase() }) : `${type} · ${formatDate(startedAt, false)}`;
  // A match is not a route to run again.
  if (isPitchSport(typeKey)) return null;
  if (savedId) {
    return <Button label={tr('Saved · Open route')} icon="flag" variant="ghost" small onPress={() => router.push(`/routes/${savedId}`)} style={[{ alignSelf: 'flex-start' }, style]} />;
  }
  return (
    <>
      <Button
        label={tr('Save route')}
        icon="flag"
        variant="secondary"
        small
        loading={save.isPending}
        onPress={() => save.mutate({ activityId, name: name.slice(0, 60) }, { onSuccess: (r) => setSavedId(r.id) })}
        style={[{ alignSelf: 'flex-start' }, style]}
      />
      {save.error ? <T variant="tiny" color={colors.danger}>{errorMessage(save.error)}</T> : null}
    </>
  );
}
