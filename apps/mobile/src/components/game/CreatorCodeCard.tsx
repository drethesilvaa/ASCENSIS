import { router } from 'expo-router';
import { useState } from 'react';
import { useJoinCreatorClub } from '@/api/community';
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
  const join = useJoinCreatorClub();
  const [code, setCode] = useState('');
  const data = referral.data;
  if (!data) return null;
  if (data.code) {
    const club = data.club;
    return (
      <>
        <ListItem icon="star" title="Creator code" detail={data.name ? `${data.code} · ${data.name}` : data.code} />
        {club ? (
          club.member ? (
            <ListItem icon="banner" title={club.name} detail="You’re a founding member" onPress={() => router.push(`/organisations/${club.id}`)} />
          ) : (
            <Card style={{ marginTop: space.sm }}>
              <T variant="heading">{`Join ${club.name}`}</T>
              <T variant="small" style={{ marginTop: space.xs, marginBottom: space.md }}>{`You signed up with ${data.name ?? data.code}'s code, so you join as a founding member. ${data.name ?? 'The creator'} sees your character name; other members don’t.`}</T>
              {join.error ? <T variant="tiny">{errorMessage(join.error)}</T> : null}
              <Button label="Join club" small loading={join.isPending} onPress={() => join.mutate({ code: data.code! }, { onSuccess: (r) => router.push(`/organisations/${r.organisationId}`) })} style={{ alignSelf: 'flex-start' }} />
            </Card>
          )
        ) : null}
      </>
    );
  }
  if (!data.canAdd) return null;
  return (
    <Card style={{ marginTop: space.sm }}>
      <T variant="heading">Got a creator code?</T>
      <T variant="small" style={{ marginTop: space.xs, marginBottom: space.md }}>If a creator sent you here, add their code to support them and get a “Joined with” badge on your profile. You can do this once, in your first week.</T>
      <Field label="Creator code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} autoComplete="off" error={add.error ? errorMessage(add.error) : undefined} />
      <Button label="Add code" small loading={add.isPending} disabled={code.trim().length < 3} onPress={() => add.mutate({ code: code.trim() })} style={{ alignSelf: 'flex-start' }} />
    </Card>
  );
}
