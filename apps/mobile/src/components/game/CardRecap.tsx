import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useMe, usePlayer } from '@/api/hooks';
import { Button } from '@/components/ui';
import { tr } from '@/lib/i18n';
import { useCelebrations } from '@/stores/celebrations';
import { rankName } from '@/lib/names';
import { canShareImages } from '@/services/shareImage';
import { radius, space } from '@/theme';
import { ShareActivitySheet, ShareCard, type ShareCardData } from './ShareCard';

/** The night ground of the share card, shown while it loads so nothing jumps. */
const NIGHT = '#0B0D14';

/** You on a card: your name and "Rank · Level n". Undefined while loading, null when there is no one to show. */
export function useCardAthlete(): ShareCardData['athlete'] | undefined {
  const me = useMe();
  const player = usePlayer(me.data?.id);
  const p = player.data?.player;
  const name = p?.name ?? null;
  const rank = p ? `${rankName(p.rankKey, p.rankName)} · ${tr('Level {0}', { 0: p.level })}` : null;
  const loading = !!me.data?.id && player.isLoading;
  // Kept stable while the strings are the same, so cards built from it are not rebuilt every render.
  return useMemo(() => (loading ? undefined : name ? { name, rank } : null), [loading, name, rank]);
}

/**
 * A finished thing's share card, shown in the page as a logged session shows
 * its recap: the card itself, then Share, which opens the share sheet. `open`
 * opens the sheet once, as soon as the card exists (the page was opened from
 * a Share button elsewhere). `pad` is the page's side padding; `hideButton`
 * leaves Share to the page.
 */
export function CardRecap({ data, open, pad = space.lg, hideButton = false }: { data: ShareCardData | null; open?: boolean; pad?: number; /** The page has its own Share (a footer). */ hideButton?: boolean }) {
  const [sharing, setSharing] = useState<ShareCardData | null>(null);
  const { width: screenWidth } = useWindowDimensions();
  const cardWidth = Math.min(screenWidth, 640) - pad * 2;

  // Celebrations draw over everything on iOS, the share sheet included: wait until the last one is closed.
  const celebrating = useCelebrations((s) => s.queue.length > 0);
  const opened = useRef(false);
  useEffect(() => {
    if (!open || opened.current || !data || !canShareImages || celebrating) return;
    opened.current = true;
    setSharing(data);
  }, [open, data, celebrating]);

  return (
    <View>
      {data ? (
        <Animated.View entering={FadeIn.duration(260)} style={{ borderRadius: radius.lg, overflow: 'hidden' }}>
          <ShareCard data={data} format="post" width={cardWidth} photoUri={null} />
        </Animated.View>
      ) : (
        <View style={{ width: cardWidth, height: Math.round(cardWidth * 1.25), borderRadius: radius.lg, backgroundColor: NIGHT, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color="#B7A6C3" />
        </View>
      )}
      {canShareImages && !hideButton ? (
        <Button label="Share" icon="share" variant="secondary" disabled={!data} onPress={() => data && setSharing(data)} style={{ marginTop: space.md }} />
      ) : null}
      <ShareActivitySheet data={sharing} onClose={() => setSharing(null)} />
    </View>
  );
}
