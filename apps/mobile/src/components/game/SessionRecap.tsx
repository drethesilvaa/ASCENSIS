import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useActivity, useMe, usePlayer } from '@/api/hooks';
import { Button } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { rankName } from '@/lib/names';
import { useUnits } from '@/lib/units';
import { canShareImages } from '@/services/shareImage';
import { radius, space } from '@/theme';
import { ShareActivitySheet, ShareCard, shareDataFromDetail, type ShareCardData } from './ShareCard';

/** The night ground of the share card, shown while the session loads so nothing jumps. */
const NIGHT = '#0B0D14';

/**
 * The recap after logging a session: the share card itself, played in (the
 * number counts up, the rolls rise, the details follow). Nothing is shared
 * unless the athlete taps Share, which opens the share sheet on the spot.
 */
export function SessionRecap({ activityId, photoDone, shareable }: { activityId: string; /** A photo finished uploading: load it into the card. */ photoDone: boolean; shareable: boolean }) {
  const activity = useActivity(activityId);
  const me = useMe();
  const { weight, distance, swim } = useUnits();
  const player = usePlayer(me.data?.id);
  const [sharing, setSharing] = useState<ShareCardData | null>(null);
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = Math.min(screenWidth, 640) - space.lg * 2;

  const { refetch } = activity;
  useEffect(() => {
    if (photoDone) void refetch();
  }, [photoDone, refetch]);

  const p = player.data?.player;
  const athleteName = p?.name;
  const athleteRank = p ? `${rankName(p.rankKey, p.rankName)} · ${tr('Level {0}', { 0: p.level })}` : null;
  // Wait for the athlete too, so the name does not pop in after the card has played.
  const waiting = !activity.data || (!!me.data?.id && player.isLoading);
  const data = useMemo(
    () => (activity.data && !waiting ? shareDataFromDetail(activity.data, athleteName ? { name: athleteName, rank: athleteRank } : null, { weight, distance, swim }) : null),
    [activity.data, waiting, athleteName, athleteRank, weight, distance, swim],
  );

  return (
    <View style={{ marginBottom: space.md }}>
      {data ? (
        <Animated.View entering={FadeIn.duration(260)} style={{ borderRadius: radius.lg, overflow: 'hidden' }}>
          <ShareCard data={data} format="post" width={cardWidth} photoUri={null} animate />
        </Animated.View>
      ) : (
        <View style={{ width: cardWidth, height: Math.round(cardWidth * 1.25), borderRadius: radius.lg, backgroundColor: NIGHT, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color="#B7A6C3" />
        </View>
      )}
      {shareable && canShareImages ? (
        <Button label="Share" icon="share" variant="secondary" disabled={!data} onPress={() => data && setSharing(data)} style={{ marginTop: space.md }} />
      ) : null}
      <ShareActivitySheet data={sharing} onClose={() => setSharing(null)} />
    </View>
  );
}
