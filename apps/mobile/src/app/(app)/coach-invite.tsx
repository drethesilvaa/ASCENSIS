import { router, useLocalSearchParams } from 'expo-router';
import { errorMessage } from '@/api/client';
import { useApiMutation } from '@/api/hooks';
import { Button, Notice, Screen, T } from '@/components/ui';
import { space } from '@/theme';

/** Opened from a coach invitation email. Accepting lets the coach attest your results. */
export default function CoachInvite() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const accept = useApiMutation<string>((t) => ({ path: '/coach/attestations/accept', method: 'POST', body: { token: t } }));
  return (
    <Screen title="Coach invitation" back>
      {accept.isSuccess ? (
        <>
          <Notice tone="success">Invitation accepted. Your coach can now attest results you record.</Notice>
          <Button label="Continue" onPress={() => router.replace('/')} style={{ marginTop: space.lg }} />
        </>
      ) : (
        <>
          <T variant="small" style={{ marginBottom: space.lg }}>
            A coach has invited you. Accepting lets them confirm results you record, such as competition results, so they count as verified. You can withdraw consent later.
          </T>
          {!token ? <Notice tone="danger">This invitation link is incomplete. Open the most recent email again.</Notice> : null}
          {accept.error ? <Notice tone="danger">{errorMessage(accept.error)}</Notice> : null}
          <Button label="Accept invitation" onPress={() => token && accept.mutate(token)} loading={accept.isPending} disabled={!token} style={{ marginTop: space.md }} />
          <Button label="Not now" variant="ghost" onPress={() => router.replace('/')} style={{ marginTop: space.sm }} />
        </>
      )}
    </Screen>
  );
}
