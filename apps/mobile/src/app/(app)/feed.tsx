import { router } from 'expo-router';
import { useFeed } from '@/api/hooks';
import { ActivityPost } from '@/components/game/ActivityPost';
import { DailyPost } from '@/components/game/DailyPost';
import { TestPost } from '@/components/game/TestPost';
import { Button, EmptyState, ErrorState, Loading, Screen, T } from '@/components/ui';
import { space } from '@/theme';

/** Friends' workouts and sports from the last 30 days, and daily puzzle results (theirs and yours), newest first. */
export default function Feed() {
  const feed = useFeed(20);
  const items = feed.data?.pages.flatMap((p) => p.items) ?? [];
  const friends = feed.data?.pages[0]?.friends ?? 0;

  return (
    <Screen title="Friends’ activity" back refreshing={feed.isRefetching && !feed.isFetchingNextPage} onRefresh={() => void feed.refetch()}>
      {feed.isLoading ? <Loading /> : feed.error && !feed.data ? (
        <ErrorState error={feed.error} onRetry={() => void feed.refetch()} />
      ) : items.length === 0 ? (
        <FeedEmpty friends={friends} />
      ) : (
        <>
          {items.map((item) => (item.kind === 'daily' ? <DailyPost key={item.id} item={item} /> : item.kind === 'test' ? <TestPost key={item.id} item={item} /> : <ActivityPost key={item.id} item={item} player={item.player} canReact largePhoto onPress={() => router.push(`/sessions/${item.id}?userId=${item.player.userId}`)} />))}
          {feed.hasNextPage ? (
            <Button label="Load more" variant="secondary" loading={feed.isFetchingNextPage} onPress={() => void feed.fetchNextPage()} style={{ marginTop: space.sm }} />
          ) : (
            <T variant="tiny" center style={{ marginTop: space.md }}>That’s everything from the last 30 days.</T>
          )}
        </>
      )}
    </Screen>
  );
}

function FeedEmpty({ friends }: { friends: number }) {
  return friends === 0
    ? <EmptyState icon="users" title="No friends yet" body="Add friends to see their workouts here and give them kudos." action="Find friends" onAction={() => router.push('/friends')} />
    : <EmptyState icon="run" title="Quiet for now" body="When your friends log a workout or a match, it shows up here." />;
}
