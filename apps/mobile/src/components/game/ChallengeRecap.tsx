import { useMemo } from 'react';
import { useMe, useTrophyRoom } from '@/api/hooks';
import type { ChallengeDetail } from '@/api/types';
import { shareDataFromChallenge } from '@/components/share/challenge';
import { CardRecap, useCardAthlete } from './CardRecap';

/**
 * A finished challenge's recap, as a logged session has one: the medal's share
 * card (what you reached, your place, the XP), then Share. `open` opens the
 * share sheet on its own (the challenge was opened from a "Share" elsewhere).
 */
export function ChallengeRecap({ detail, open }: { detail: ChallengeDetail; open?: boolean }) {
  const me = useMe();
  const room = useTrophyRoom(me.data?.id);
  const athlete = useCardAthlete();
  const shelf = room.data?.visible ? room.data.challenges : null;
  // Wait for the athlete, so the name does not pop in after the card has shown.
  const data = useMemo(() => (athlete === undefined ? null : shareDataFromChallenge(detail, athlete, shelf)), [detail, athlete, shelf]);
  return <CardRecap data={data} open={open} />;
}
