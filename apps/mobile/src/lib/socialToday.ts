/**
 * The "Today" card on the Social tab: of everything the social side has for the player, the one thing
 * to show first. Pure, so the order is easy to test. The screen feeds it what it has already loaded.
 */
export type SocialSegment = 'friends' | 'compete' | 'play';

export type TodayItem =
  | { kind: 'friendRequest'; id: string; userId: string; name: string }
  | { kind: 'rivalryInvite'; id: string; name: string; metricName: string; shareValues?: boolean }
  | { kind: 'challengeInvite'; id: string; title: string }
  | { kind: 'tagged'; count: number }
  | { kind: 'dare'; gameKey: string; title: string }
  | { kind: 'rivalAhead'; id: string; name: string; metricName: string }
  | { kind: 'friendSession'; id: string; userId: string; name: string };

export interface TodayInput {
  friendRequests: { id: string; userId: string; name: string }[];
  rivalryInvites: { id: string; name: string; metricName: string; shareValues?: boolean }[];
  challengeInvites: { id: string; title: string }[];
  taggedWorkouts: number;
  dare: { gameKey: string; title: string } | null;
  /** Active rivalries where the rival is ahead. */
  rivalsAhead: { id: string; name: string; metricName: string }[];
  /** The newest friend session you have not given kudos on. */
  friendSession: { id: string; userId: string; name: string } | null;
}

export interface Today {
  /** The item the card shows, or null when there is nothing to say. */
  top: TodayItem | null;
  /** Answers other people are waiting for, after the top one. The segments list them all. */
  moreWaiting: TodayItem[];
}

/** Things a person asked of you, then the softer prompts. Within each group, the order here is the order of priority. */
export function todayItems(input: TodayInput): { waiting: TodayItem[]; soft: TodayItem[] } {
  const waiting: TodayItem[] = [
    ...input.friendRequests.map((r): TodayItem => ({ kind: 'friendRequest', ...r })),
    ...input.rivalryInvites.map((r): TodayItem => ({ kind: 'rivalryInvite', ...r })),
    ...input.challengeInvites.map((c): TodayItem => ({ kind: 'challengeInvite', ...c })),
    ...(input.taggedWorkouts > 0 ? [{ kind: 'tagged', count: input.taggedWorkouts } as TodayItem] : []),
    ...(input.dare ? [{ kind: 'dare', ...input.dare } as TodayItem] : []),
  ];
  const soft: TodayItem[] = [
    ...input.rivalsAhead.map((r): TodayItem => ({ kind: 'rivalAhead', ...r })),
    ...(input.friendSession ? [{ kind: 'friendSession', ...input.friendSession } as TodayItem] : []),
  ];
  return { waiting, soft };
}

export function pickToday(input: TodayInput): Today {
  const { waiting, soft } = todayItems(input);
  const all = [...waiting, ...soft];
  return { top: all[0] ?? null, moreWaiting: waiting.slice(1) };
}

/** Which segment holds the thing, so "more waiting" can take you there. */
export function segmentOf(item: TodayItem): SocialSegment {
  switch (item.kind) {
    case 'friendRequest':
    case 'tagged':
    case 'friendSession':
      return 'friends';
    case 'rivalryInvite':
    case 'challengeInvite':
    case 'rivalAhead':
      return 'compete';
    case 'dare':
      return 'play';
  }
}

/** What else counts as news in a segment besides things waiting on the player. */
export interface SegmentNews {
  /** A friend has logged a session the player has not seen. */
  newFriendActivity: boolean;
}

/** Segments with something to act on or see: people waiting on you, plus new friend activity or a rival ahead. Play lights only for a friend's dare. */
export function segmentDots(input: TodayInput, news: SegmentNews = { newFriendActivity: false }): Record<SocialSegment, boolean> {
  const dots: Record<SocialSegment, boolean> = { friends: news.newFriendActivity, compete: input.rivalsAhead.length > 0, play: false };
  for (const item of todayItems(input).waiting) dots[segmentOf(item)] = true;
  return dots;
}

/** A friend's session is "today's news" for two days; older than that it only lives in the feed. */
export const FRESH_SESSION_MS = 48 * 3600 * 1000;

/** What the screen has loaded, in the shape the API gives it, trimmed to what the ranking reads. Any part may still be missing. */
export interface TodaySource {
  incomingFriends?: { id: string; player: { userId: string; name: string } }[];
  incomingRivalries?: { id: string; metricName: string; shareValues?: boolean; rival?: { name: string } | null }[];
  activeRivalries?: { id: string; metricName: string; notStarted?: boolean; myScore: number; rivalScore: number; rival?: { name: string } | null }[];
  challengeInvitations?: { id: string; title: string }[];
  taggedWorkouts?: number;
  dare?: { game: { key: string }; title: string } | null;
  feedItems?: { id: string; kind?: string; reactions?: { mine: string | null }; player: { userId: string; name: string }; activity?: { startedAt: string } }[];
  /** Milliseconds, so the screen decides when "now" moves. */
  now: number;
}

/** Everything the ranking needs, from whatever has loaded. Missing parts count as empty rather than blocking the rest. */
export function buildTodayInput(src: TodaySource): TodayInput {
  const ahead = (src.activeRivalries ?? []).filter((r) => !r.notStarted && r.myScore < r.rivalScore && r.rival);
  const session = (src.feedItems ?? []).find((i) => i.kind !== 'daily' && i.kind !== 'test' && !i.reactions?.mine && !!i.activity && src.now - Date.parse(i.activity.startedAt) < FRESH_SESSION_MS);
  return {
    friendRequests: (src.incomingFriends ?? []).map((r) => ({ id: r.id, userId: r.player.userId, name: r.player.name })),
    rivalryInvites: (src.incomingRivalries ?? []).map((r) => ({ id: r.id, name: r.rival?.name ?? 'Someone', metricName: r.metricName, ...(r.shareValues ? { shareValues: true } : {}) })),
    challengeInvites: (src.challengeInvitations ?? []).map((c) => ({ id: c.id, title: c.title })),
    taggedWorkouts: src.taggedWorkouts ?? 0,
    dare: src.dare ? { gameKey: src.dare.game.key, title: src.dare.title } : null,
    rivalsAhead: ahead.map((r) => ({ id: r.id, name: r.rival!.name, metricName: r.metricName })),
    friendSession: session ? { id: session.id, userId: session.player.userId, name: session.player.name } : null,
  };
}

/** A friend has logged a session newer than the last one seen. The first open on a device (nothing seen yet) counts as seen. */
export function isNewFriendActivity(seenAt: number | null, newest: number): boolean {
  return seenAt !== null && newest > seenAt;
}

/** What the card's one button does: a POST to answer, a screen to open, or today's daily to play. */
export interface TodayAction { label: string; post?: string; href?: string; play?: string }

export function todayAction(item: TodayItem): TodayAction {
  switch (item.kind) {
    case 'friendRequest': return { label: 'Accept', post: `/friends/requests/${item.id}/accept` };
    // A duel that shares values is accepted on its screen, where the notice is.
    case 'rivalryInvite': return item.shareValues ? { label: 'Open', href: `/rivalries/${item.id}` } : { label: 'Accept', post: `/rivalries/${item.id}/accept` };
    case 'challengeInvite': return { label: 'Accept', post: `/challenges/${item.id}/join` };
    case 'tagged': return { label: 'Review', href: '/activity-tags' };
    case 'dare': return { label: 'Play', play: item.gameKey };
    case 'rivalAhead': return { label: 'Open', href: `/rivalries/${item.id}` };
    case 'friendSession': return { label: 'See it', href: `/sessions/${item.id}?userId=${item.userId}` };
  }
}

/** The one line the card shows. */
export function todayTitle(item: TodayItem): string {
  switch (item.kind) {
    case 'friendRequest': return `${item.name} wants to be friends`;
    case 'rivalryInvite': return `${item.name} challenged you`;
    case 'challengeInvite': return item.title;
    case 'tagged': return item.count === 1 ? 'A friend tagged you in a workout' : `${item.count} tagged workouts`;
    case 'dare': return item.title;
    case 'rivalAhead': return `${item.name} is ahead of you`;
    case 'friendSession': return `${item.name} logged a workout`;
  }
}

/** True for things another person is waiting on you for; false for plain news. */
export const isWaitingOnYou = (item: TodayItem): boolean => item.kind !== 'rivalAhead' && item.kind !== 'friendSession';
