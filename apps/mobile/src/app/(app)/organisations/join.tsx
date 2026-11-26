import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { errorMessage } from '@/api/client';
import { useClubPreview, useJoinCreatorClub, useMyOrganisations } from '@/api/community';
import { accentColor } from '@/components/art/Crest';
import { ClubAvatar } from '@/components/game/Club';
import { Async, Button, Card, Notice, Screen, T, Toggle } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { colors, space } from '@/theme';

/**
 * Opened from a creator's club link (…://join?code=NIA) or a code typed in the
 * app: what the club is, a choice about the leaderboard, and one button.
 */
export default function JoinClub() {
  const params = useLocalSearchParams<{ code?: string }>();
  const code = typeof params.code === 'string' ? params.code.trim().toUpperCase() : '';
  const preview = useClubPreview(code);
  const mine = useMyOrganisations();
  const join = useJoinCreatorClub();
  // Off until the person turns it on: it shows their character name to other members.
  const [show, setShow] = useState(false);

  return (
    <Screen title="Join a club" back>
      {!code ? <Notice tone="danger">This club link is incomplete. Ask the creator for their link or code.</Notice> : (
        <Async query={preview}>
          {(p) => {
            if (!p.valid || !p.club) return <Notice tone="danger">{`No creator club uses the code ${code}.`}</Notice>;
            const club = p.club;
            const accent = club.accentColor ? accentColor(club.accentColor) : colors.gold;
            const already = club.id ? mine.data?.some((m) => m.organisationId === club.id) : false;
            return (
              <>
                <Card accent={accent}>
                  <View style={{ alignItems: 'center' }}>
                    <ClubAvatar photoUrl={club.photoUrl} name={club.name} accent={accent} size={96} />
                    <T variant="heading" center style={{ marginTop: space.md, fontSize: 20, lineHeight: 26 }}>{club.name}</T>
                    {p.name ? <T variant="small" center>{`A creator club by ${p.name}`}</T> : null}
                    {club.members !== undefined ? <T variant="tiny" center style={{ marginTop: space.xxs }}>{club.members === 1 ? '1 member' : `${formatNumber(club.members)} members`}</T> : null}
                    {club.bio ? <T center style={{ marginTop: space.md }}>{club.bio}</T> : null}
                  </View>
                </Card>
                {already ? (
                  <>
                    <Notice tone="success">You are already in this club.</Notice>
                    <Button label="Open the club" onPress={() => club.id && router.replace(`/organisations/${club.id}`)} style={{ marginTop: space.md }} />
                  </>
                ) : (
                  <>
                    <T variant="small" style={{ marginTop: space.lg }}>{`You get ${p.name ?? 'the creator'}’s members-only challenges and posts. ${p.name ?? 'The creator'} sees your character name; your training stays private.`}</T>
                    <Toggle label="Show me on the club leaderboard" description="Your character name and this week’s XP, visible to other members. You can change it any time." value={show} onChange={setShow} />
                    {join.error ? <Notice tone="danger">{errorMessage(join.error)}</Notice> : null}
                    <Button label="Join club" loading={join.isPending} style={{ marginTop: space.md }}
                      onPress={() => join.mutate({ code, showOnLeaderboard: show }, { onSuccess: (r) => router.replace(`/organisations/${r.organisationId}`) })} />
                    <Button label="Not now" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={{ marginTop: space.sm }} />
                  </>
                )}
              </>
            );
          }}
        </Async>
      )}
    </Screen>
  );
}
