import { useState } from 'react';
import { errorMessage } from '@/api/client';
import { useApiMutation, useMyReferral } from '@/api/hooks';
import { Button, Card, Field, ListItem, T } from '@/components/ui';
import { space } from '@/theme';

/**
 * Settings row for a creator (influencer) code: shows the one used, or lets a
 * new account add one during its first week. Hidden once that window closes
 * without a code.
 */
export function CreatorCodeCard() {
  const referral = useMyReferral();
  const add = useApiMutation<{ code: string }>((body) => ({ path: '/me/referral', method: 'POST', body }));
  const [code, setCode] = useState('');
  const data = referral.data;
  if (!data) return null;
  if (data.code) return <ListItem icon="star" title="Creator code" detail={data.name ? `${data.code} · ${data.name}` : data.code} />;
  if (!data.canAdd) return null;
  return (
    <Card style={{ marginTop: space.sm }}>
      <T variant="heading">Got a creator code?</T>
      <T variant="small" style={{ marginTop: space.xs, marginBottom: space.md }}>If a creator sent you here, add their code to support them and get a "Joined with" badge on your profile. You can do this once, in your first week.</T>
      <Field label="Creator code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} autoComplete="off" error={add.error ? errorMessage(add.error) : undefined} />
      <Button label="Add code" small loading={add.isPending} disabled={code.trim().length < 3} onPress={() => add.mutate({ code: code.trim() })} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}
