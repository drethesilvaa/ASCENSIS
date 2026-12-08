import { describe, expect, it } from 'vitest';
import { buildTodayInput, isNewFriendActivity, isWaitingOnYou, pickToday, segmentDots, segmentOf, todayAction, todayTitle, type TodayInput, type TodaySource } from '../src/lib/socialToday';
import { useSocialSegment } from '../src/stores/socialSegment';

const empty: TodayInput = { friendRequests: [], rivalryInvites: [], challengeInvites: [], taggedWorkouts: 0, dare: null, rivalsAhead: [], friendSession: null };

describe('pickToday', () => {
  it('has nothing to show when there is nothing', () => {
    expect(pickToday(empty)).toEqual({ top: null, moreWaiting: [] });
  });

  it('puts a friend request ahead of a rivalry invite, a dare and a rival ahead', () => {
    const today = pickToday({
      ...empty,
      friendRequests: [{ id: 'f1', userId: 'u1', name: 'Ana' }],
      rivalryInvites: [{ id: 'r1', name: 'Rui', metricName: 'Steps' }],
      dare: { gameKey: 'sudoku', title: 'Mia did it' },
      rivalsAhead: [{ id: 'r2', name: 'Rui', metricName: 'Steps' }],
    });
    expect(today.top).toMatchObject({ kind: 'friendRequest', name: 'Ana' });
    expect(today.moreWaiting.map((i) => i.kind)).toEqual(['rivalryInvite', 'dare']);
  });

  it('answers to people come before soft prompts', () => {
    const today = pickToday({ ...empty, taggedWorkouts: 2, friendSession: { id: 's', userId: 'u', name: 'Mia' } });
    expect(today.top).toMatchObject({ kind: 'tagged', count: 2 });
    expect(today.moreWaiting).toEqual([]);
  });

  it('falls back to a rival ahead, then a friend session', () => {
    const session = { id: 's', userId: 'u', name: 'Mia' };
    expect(pickToday({ ...empty, rivalsAhead: [{ id: 'r', name: 'Rui', metricName: 'Steps' }], friendSession: session }).top?.kind).toBe('rivalAhead');
    expect(pickToday({ ...empty, friendSession: session }).top?.kind).toBe('friendSession');
  });
});

describe('segments', () => {
  it('maps each item to the segment that lists it', () => {
    expect(segmentOf({ kind: 'friendRequest', id: '1', userId: 'u', name: 'A' })).toBe('friends');
    expect(segmentOf({ kind: 'challengeInvite', id: '1', title: 'T' })).toBe('compete');
    expect(segmentOf({ kind: 'dare', gameKey: 'sudoku', title: 'T' })).toBe('play');
  });

  it('lights dots for things waiting, but not for a friend session on its own', () => {
    const dots = segmentDots({ ...empty, rivalryInvites: [{ id: 'r', name: 'Rui', metricName: 'Steps' }], friendSession: { id: 's', userId: 'u', name: 'Mia' } });
    expect(dots).toEqual({ friends: false, compete: true, play: false });
  });

  it('lights dots for news: new friend activity and a rival ahead, but never Play without a dare', () => {
    const news = { newFriendActivity: true };
    expect(segmentDots({ ...empty, rivalsAhead: [{ id: 'r', name: 'Rui', metricName: 'Steps' }] }, news)).toEqual({ friends: true, compete: true, play: false });
    expect(segmentDots(empty, { newFriendActivity: false })).toEqual({ friends: false, compete: false, play: false });
  });
});

const NOW = Date.parse('2026-12-08T12:00:00Z');
const hoursAgo = (h: number) => new Date(NOW - h * 3600_000).toISOString();
const src = (over: Partial<TodaySource> = {}): TodaySource => ({ now: NOW, ...over });
const session = (id: string, hours: number, mine: string | null = null) => ({ id, player: { userId: `u-${id}`, name: `Friend ${id}` }, activity: { startedAt: hoursAgo(hours) }, reactions: { mine } });

describe('buildTodayInput', () => {
  it('treats anything that has not loaded as empty', () => {
    expect(buildTodayInput(src())).toEqual(empty);
  });

  it('still reports what has loaded when other parts are missing', () => {
    const input = buildTodayInput(src({ incomingFriends: [{ id: 'f1', player: { userId: 'u1', name: 'Ana' } }] }));
    expect(pickToday(input).top).toMatchObject({ kind: 'friendRequest', name: 'Ana' });
  });

  it('only counts a friend session from the last 48 hours that has no kudos from you', () => {
    expect(buildTodayInput(src({ feedItems: [session('old', 6 * 24)] })).friendSession).toBeNull();
    expect(buildTodayInput(src({ feedItems: [session('done', 2, '💪')] })).friendSession).toBeNull();
    expect(buildTodayInput(src({ feedItems: [session('old', 6 * 24), session('new', 5)] })).friendSession).toMatchObject({ id: 'new', name: 'Friend new' });
  });

  it('ignores daily and test posts in the feed', () => {
    const daily = { id: 'd', kind: 'daily', player: { userId: 'u', name: 'Mia' } };
    const test = { id: 't', kind: 'test', player: { userId: 'u', name: 'Mia' } };
    expect(buildTodayInput(src({ feedItems: [daily, test] })).friendSession).toBeNull();
  });

  it('flags a rival ahead only for a started rivalry you are losing', () => {
    const rival = { name: 'Rui' };
    const input = buildTodayInput(src({ activeRivalries: [
      { id: 'a', metricName: 'Steps', myScore: 5, rivalScore: 9, rival },
      { id: 'b', metricName: 'Steps', myScore: 9, rivalScore: 5, rival },
      { id: 'c', metricName: 'Steps', myScore: 0, rivalScore: 3, notStarted: true, rival },
      { id: 'd', metricName: 'Steps', myScore: 1, rivalScore: 3, rival: null },
    ] }));
    expect(input.rivalsAhead).toEqual([{ id: 'a', name: 'Rui', metricName: 'Steps' }]);
  });

  it('carries invites, tags and the dare through', () => {
    const input = buildTodayInput(src({
      incomingRivalries: [{ id: 'r1', metricName: 'Steps', rival: null }],
      challengeInvitations: [{ id: 'c1', title: '10k week' }],
      taggedWorkouts: 2,
      dare: { game: { key: 'sudoku' }, title: 'Mia did it' },
    }));
    expect(input.rivalryInvites).toEqual([{ id: 'r1', name: 'Someone', metricName: 'Steps' }]);
    expect(input.challengeInvites).toEqual([{ id: 'c1', title: '10k week' }]);
    expect(input.taggedWorkouts).toBe(2);
    expect(input.dare).toEqual({ gameKey: 'sudoku', title: 'Mia did it' });
  });
});

describe('the dots, end to end', () => {
  const dotsFor = (over: Partial<TodaySource>, seenAt: number | null = NOW, newest = NOW) => segmentDots(buildTodayInput(src(over)), { newFriendActivity: isNewFriendActivity(seenAt, newest) });

  it('shows none on a quiet day', () => {
    expect(dotsFor({})).toEqual({ friends: false, compete: false, play: false });
  });

  it('lights Friends for a request, a tag or a session you have not seen', () => {
    expect(dotsFor({ incomingFriends: [{ id: 'f', player: { userId: 'u', name: 'Ana' } }] }).friends).toBe(true);
    expect(dotsFor({ taggedWorkouts: 1 }).friends).toBe(true);
    expect(dotsFor({}, NOW - 1000, NOW).friends).toBe(true);
  });

  it('does not light Friends on a first open, or when everything is seen', () => {
    expect(dotsFor({}, null, NOW).friends).toBe(false);
    expect(dotsFor({}, NOW, NOW).friends).toBe(false);
  });

  it('lights Compete for an invite or a rival ahead, and Play only for a dare', () => {
    expect(dotsFor({ challengeInvitations: [{ id: 'c', title: 'T' }] }).compete).toBe(true);
    expect(dotsFor({ activeRivalries: [{ id: 'a', metricName: 'Steps', myScore: 1, rivalScore: 2, rival: { name: 'Rui' } }] }).compete).toBe(true);
    expect(dotsFor({ dare: { game: { key: 'math' }, title: 'T' } }).play).toBe(true);
    expect(dotsFor({ feedItems: [session('x', 1)] }).play).toBe(false);
  });
});

describe('the card', () => {
  it('answers each waiting item with the right request', () => {
    expect(todayAction({ kind: 'friendRequest', id: 'f1', userId: 'u', name: 'Ana' })).toEqual({ label: 'Accept', post: '/friends/requests/f1/accept' });
    expect(todayAction({ kind: 'rivalryInvite', id: 'r1', name: 'Rui', metricName: 'Steps' })).toEqual({ label: 'Accept', post: '/rivalries/r1/accept' });
    expect(todayAction({ kind: 'challengeInvite', id: 'c1', title: 'T' })).toEqual({ label: 'Accept', post: '/challenges/c1/join' });
  });

  it('opens screens or plays for the rest', () => {
    expect(todayAction({ kind: 'tagged', count: 1 })).toEqual({ label: 'Review', href: '/activity-tags' });
    expect(todayAction({ kind: 'dare', gameKey: 'sudoku', title: 'T' })).toEqual({ label: 'Play', play: 'sudoku' });
    expect(todayAction({ kind: 'rivalAhead', id: 'r1', name: 'Rui', metricName: 'Steps' })).toEqual({ label: 'Open', href: '/rivalries/r1' });
    expect(todayAction({ kind: 'friendSession', id: 's1', userId: 'u1', name: 'Mia' })).toEqual({ label: 'See it', href: '/sessions/s1?userId=u1' });
  });

  it('words its one line, and marks only answerable items as waiting on you', () => {
    expect(todayTitle({ kind: 'friendRequest', id: '1', userId: 'u', name: 'Ana' })).toBe('Ana wants to be friends');
    expect(todayTitle({ kind: 'tagged', count: 1 })).toBe('A friend tagged you in a workout');
    expect(todayTitle({ kind: 'tagged', count: 3 })).toBe('3 tagged workouts');
    expect(isWaitingOnYou({ kind: 'dare', gameKey: 'sudoku', title: 'T' })).toBe(true);
    expect(isWaitingOnYou({ kind: 'friendSession', id: '1', userId: 'u', name: 'Mia' })).toBe(false);
  });
});

describe('segment memory', () => {
  it('starts on Friends and keeps the choice', () => {
    expect(useSocialSegment.getState().segment).toBe('friends');
    useSocialSegment.getState().setSegment('compete');
    expect(useSocialSegment.getState().segment).toBe('compete');
    useSocialSegment.getState().setSegment('friends');
  });
});
