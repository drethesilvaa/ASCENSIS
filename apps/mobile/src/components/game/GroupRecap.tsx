import { useQueries } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { api } from '@/api/client';
import { useMe, usePlayer } from '@/api/hooks';
import type { ActivityDetail } from '@/api/types';
import type { GroupSession, ShareTrophy } from '@/components/share/data';
import { Button } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { rankName } from '@/lib/names';
import { useUnits } from '@/lib/units';
import { canShareImages } from '@/services/shareImage';
import { radius, space } from '@/theme';
import { ShareActivitySheet, ShareCard, shareDataFromBrick, shareDataFromWeek, type ShareCardData } from './ShareCard';

const NIGHT = '#0B0D14';

/** The athlete's name and rank for a card's footer; `ready` once the player has loaded (or there is none). */
function useAthlete() {
  const me = useMe();
  const player = usePlayer(me.data?.id);
  const p = player.data?.player;
  const name = p?.name;
  const rank = p ? `${rankName(p.rankKey, p.rankName)} · ${tr('Level {0}', { 0: p.level })}` : null;
  return { athlete: name ? { name, rank } : null, key: `${name ?? ''}|${rank ?? ''}`, ready: !(!!me.data?.id && player.isLoading) };
}

/**
 * The recap after logging a brick session: one card for all its legs. Each leg
 * is fetched under the key the activity screen uses (records and trophies live
 * there), so opening one later is already cached. A brick has at most 6 legs.
 * `xp`: the session's total gain, so the card matches the ring above it.
 */
export function BrickRecap({ activityIds, xp }: { activityIds: string[]; xp?: number }) {
  const legs = useQueries({ queries: activityIds.map((id) => ({ queryKey: ['activity', id], queryFn: () => api<ActivityDetail>(`/activities/${id}`) })) });
  const { athlete, key: who, ready } = useAthlete();
  const { weight, distance, swim } = useUnits();
  const details = legs.map((q) => q.data);
  const loaded = details.every(Boolean);
  const key = details.map((d) => d?.id ?? '').join();
  const data = useMemo(
    () => (loaded && ready ? shareDataFromBrick(details as ActivityDetail[], athlete, { weight, distance, swim }, xp) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, loaded, ready, who, weight, distance, swim, xp],
  );
  // Without every leg the card would tell a different session: show nothing rather than part of it.
  if (legs.some((q) => q.isError)) return null;
  return <GroupCard data={data} />;
}

/**
 * The recap after logging a week, built from the rows just logged: a week can
 * hold 21 sessions, and a request for each would only repeat what the form
 * already knows. `trophies` are the ones the batch unlocked.
 */
export function WeekRecap({ sessions, trophies, xp }: { sessions: GroupSession[]; trophies: ShareTrophy[]; xp?: number }) {
  const { athlete, key: who, ready } = useAthlete();
  const { weight, distance, swim } = useUnits();
  // The screen rebuilds these arrays on every render: key the card on what they hold, so it is built (and played in) once.
  const content = JSON.stringify([sessions, trophies]);
  const data = useMemo(
    () => (ready ? shareDataFromWeek(sessions, trophies, athlete, { weight, distance, swim }, xp) : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [content, ready, who, weight, distance, swim, xp],
  );
  // A week of meals or sleep has nothing to list.
  if (data === null) return null;
  return <GroupCard data={data ?? null} />;
}

/** The card, played in like a single session's, and its Share button. */
function GroupCard({ data }: { data: ShareCardData | null }) {
  const [sharing, setSharing] = useState<ShareCardData | null>(null);
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = Math.min(screenWidth, 640) - space.lg * 2;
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
      {canShareImages ? (
        <Button label="Share" icon="share" variant="secondary" disabled={!data} onPress={() => data && setSharing(data)} style={{ marginTop: space.md }} />
      ) : null}
      <ShareActivitySheet data={sharing} onClose={() => setSharing(null)} />
    </View>
  );
}
