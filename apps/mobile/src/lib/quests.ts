import type { Quest, QuestBoard } from '@/api/types';

export const isClaimable = (q: Quest | null | undefined): q is Quest => q?.status === 'completed';

/** Every quest on the board that is finished and waiting to be claimed, bonus and friend quests included. */
export function claimableQuests(q: QuestBoard): Quest[] {
  return [
    ...q.daily, ...q.weekly, ...q.monthly, ...q.milestones, ...q.events,
    q.bonus?.set, q.bonus?.stamps, q.friendQuest?.quest,
  ].filter(isClaimable);
}
