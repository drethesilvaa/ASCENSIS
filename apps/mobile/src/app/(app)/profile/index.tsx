import { getRace } from '@ascensis/engine';
import { router } from 'expo-router';
import { useMe, usePlayer } from '@/api/hooks';
import { EmailVerificationNotice } from '@/components/game/EmailVerificationNotice';
import { ProfileView } from '@/components/game/ProfileView';
import { Async, Button, ErrorState, Loading, Row, Screen } from '@/components/ui';
import { space } from '@/theme';

/** Your own profile, shown the way friends see it, with edit controls. */
export default function MyProfile() {
  const me = useMe();
  const player = usePlayer(me.data?.id);

  if (me.isLoading) return <Screen title="Profile" back><Loading /></Screen>;
  if (!me.data) return <Screen title="Profile" back><ErrorState error={me.error} onRetry={() => void me.refetch()} /></Screen>;

  return (
    <Screen title="Profile" back refreshing={player.isRefetching} onRefresh={() => void player.refetch()} glow={getRace(player.data?.player.raceKey ?? 'human')?.palette.glow}>
      <EmailVerificationNotice />
      <Async query={player}>
        {({ player: p, publicSummary, joinedWith }) => (
          <ProfileView
            player={p}
            isMe
            summary={publicSummary}
            joinedWith={joinedWith}
            actions={(
              <Row gap={space.sm}>
                <Button label="Edit profile" icon="edit" variant="secondary" small onPress={() => router.push('/profile/edit')} style={{ flex: 1 }} />
                <Button label="Settings" icon="gear" variant="secondary" small onPress={() => router.push('/settings')} style={{ flex: 1 }} />
              </Row>
            )}
          />
        )}
      </Async>
    </Screen>
  );
}
