import { ago, createAthlete, createTestApp, localDay, log, resetData, run, type Athlete, type TestApp } from './helpers.js';

type QuestView = { id: string; key: string; status: string; progress: number; reward: { xp: number } };
type Board = {
  daily: QuestView[];
  weekly: QuestView[];
  bonus: { set: QuestView | null; stamps: (QuestView & { days: { date: string; stamped: boolean }[] }) | null };
  dailySwap: { left: number };
  friendQuest: { quest: QuestView; partner: { userId: string }; mine: number; theirs: number } | null;
};

/** Dailies that one ordinary morning can finish, so the full set is testable. */
const EASY_DAILIES = ['daily_move', 'daily_walk', 'daily_mobility'];

describe('quest loop', () => {
  let t: TestApp;
  const board = async (a: Athlete): Promise<Board> => (await t.api().get('/api/v1/quests').set(a.auth).expect(200)).body;
  const befriend = async (x: Athlete, y: Athlete) => {
    await t.api().post('/api/v1/friends/requests').set(x.auth).send({ userId: y.id }).expect(201);
    const incoming = (await t.api().get('/api/v1/friends').set(y.auth).expect(200)).body.incoming;
    await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(y.auth).expect(200);
  };
  const restoreContent = () => t.prisma.questDefinition.updateMany({ where: { category: { in: ['daily', 'friends'] } }, data: { active: true } });

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
  });
  afterAll(async () => {
    await restoreContent();
    await t.close();
  });

  describe('bonus quests', () => {
    beforeAll(() => t.prisma.questDefinition.updateMany({ where: { category: 'daily', key: { notIn: [...EASY_DAILIES, 'daily_full_set'] } }, data: { active: false } }));
    afterAll(restoreContent);

    it('offers the dailies easiest first, then pays the full set and stamps the day, and takes the set back if a daily reopens', async () => {
      const a = await createAthlete(t, 'Setter');
      let q = await board(a);
      expect(q.daily.map((x) => x.key).sort()).toEqual([...EASY_DAILIES].sort());
      const xp = q.daily.map((x) => x.reward.xp);
      expect(xp).toEqual([...xp].sort((m, n) => m - n));
      expect(q.daily.some((x) => x.key === 'daily_full_set')).toBe(false);
      expect(q.bonus.set).toMatchObject({ key: 'daily_full_set', status: 'active', progress: 0 });
      expect(q.bonus.stamps?.days).toHaveLength(7);
      expect(q.bonus.stamps?.days.some((d) => d.stamped)).toBe(false);

      await log(t, a, run(0, 5, 30));
      await log(t, a, { typeKey: 'walking', startedAt: ago(0, 5), durationSec: 35 * 60, metrics: { distanceKm: 3 } });
      q = await board(a);
      expect(q.bonus.set).toMatchObject({ status: 'active', progress: 0 });
      expect(q.bonus.stamps).toMatchObject({ progress: 1 });
      expect(q.bonus.stamps?.days.filter((d) => d.stamped)).toHaveLength(1);

      const mobility = await log(t, a, { typeKey: 'mobility', startedAt: ago(0, 1), durationSec: 15 * 60, metrics: {} });
      q = await board(a);
      expect(q.bonus.set).toMatchObject({ status: 'completed', progress: 1 });
      await t.api().post(`/api/v1/quests/${q.bonus.set!.id}/claim`).set(a.auth).expect(201);

      const removed = (await t.api().delete(`/api/v1/activities/${mobility.activity.id}`).set(a.auth).expect(200)).body;
      expect(removed.progress.events.some((e: { type: string; payload: { questKey: string } }) => e.type === 'quest_reward_revoked' && e.payload.questKey === 'daily_full_set')).toBe(true);
      expect((await board(a)).bonus.set).toMatchObject({ status: 'active', progress: 0 });
    });
  });

  describe('the weekly test quest', () => {
    const weeklyKeys = async (a: Athlete) => (await board(a)).weekly.map((x) => x.key);
    // Drops this week's weekly quests and marks the cached state stale, so the next board call draws them again.
    const redraw = async (a: Athlete) => {
      await t.prisma.userQuest.deleteMany({ where: { userId: a.id, quest: { category: 'weekly' } } });
      await t.prisma.character.update({ where: { userId: a.id }, data: { calculatedAt: new Date(ago(3)) } });
    };

    it('is on a new level-1 athlete\'s week, though the quest is otherwise level 2', async () => {
      const a = await createAthlete(t, 'Newcomer');
      const keys = await weeklyKeys(a);
      expect(keys).toContain('weekly_assessment');
      expect(keys).toHaveLength(4);
    });

    it('leaves the week alone once a fresh result exists, and comes back when that test is due for a retest', async () => {
      const a = await createAthlete(t, 'Retester');
      await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'plank_hold', rawValue: 90 }).expect(201);
      await redraw(a);
      const fresh = await weeklyKeys(a);
      expect(fresh).toHaveLength(4);
      expect(fresh).not.toContain('weekly_assessment');

      await t.prisma.assessment.updateMany({ where: { userId: a.id }, data: { localDate: localDay(60), measuredAt: new Date(ago(60)) } });
      await redraw(a);
      const keys = await weeklyKeys(a);
      expect(keys).toContain('weekly_assessment');
      expect(keys).toHaveLength(4);
    });
  });

  describe('swapping a daily', () => {
    it('replaces one unfinished daily a day with one not offered yet', async () => {
      const a = await createAthlete(t, 'Swapper');
      let q = await board(a);
      expect(q.dailySwap.left).toBe(1);
      const [out, ...kept] = q.daily;
      await t.api().post(`/api/v1/quests/${out!.id}/swap`).set(a.auth).expect(201);

      q = await board(a);
      expect(q.daily).toHaveLength(3);
      expect(q.daily.map((x) => x.key)).not.toContain(out!.key);
      expect(q.daily.map((x) => x.key)).toEqual(expect.arrayContaining(kept.map((x) => x.key)));
      expect(q.dailySwap.left).toBe(0);
      await t.api().post(`/api/v1/quests/${q.daily[0]!.id}/swap`).set(a.auth).expect(409);
    });

    it('refuses quests that are not today\'s unfinished dailies', async () => {
      const a = await createAthlete(t, 'NoSwap');
      const q = await board(a);
      await t.api().post(`/api/v1/quests/${q.weekly[0]!.id}/swap`).set(a.auth).expect(409);
      await t.api().post(`/api/v1/quests/${q.bonus.set!.id}/swap`).set(a.auth).expect(409);
      const other = await createAthlete(t, 'Other');
      await t.api().post(`/api/v1/quests/${q.daily[0]!.id}/swap`).set(other.auth).expect(404);
    });
  });

  describe('friend quest', () => {
    beforeAll(() => t.prisma.questDefinition.updateMany({ where: { category: 'friends', key: { not: 'friends_sessions' } }, data: { active: false } }));

    it('pairs two friends for the week, counts both, and pays both', async () => {
      const a = await createAthlete(t, 'PairA');
      const b = await createAthlete(t, 'PairB');
      await befriend(a, b);

      let qa = await board(a);
      expect(qa.friendQuest).toMatchObject({ quest: { key: 'friends_sessions', status: 'active' }, partner: { userId: b.id }, mine: 0, theirs: 0 });
      expect((await board(b)).friendQuest?.partner.userId).toBe(a.id);
      // The friend quest has its own place, not the weekly list.
      expect(qa.weekly.some((x) => x.key === 'friends_sessions')).toBe(false);

      // An athlete is in one pair a week: a third friend of A finds nobody free.
      const c = await createAthlete(t, 'PairC');
      await befriend(a, c);
      expect((await board(c)).friendQuest).toBeNull();

      for (const h of [2, 5, 8]) await log(t, a, run(0, 5, 30, {}, h));
      qa = await board(a);
      expect(qa.friendQuest).toMatchObject({ mine: 3, theirs: 0, quest: { status: 'active', progress: 3 } });

      const runs = [];
      for (const h of [2, 5, 8]) runs.push(await log(t, b, run(0, 5, 30, {}, h)));
      expect((await board(b)).friendQuest).toMatchObject({ mine: 3, theirs: 3, quest: { status: 'completed' } });
      // B's sessions completed A's copy too.
      qa = await board(a);
      expect(qa.friendQuest?.quest.status).toBe('completed');
      await t.api().post(`/api/v1/quests/${qa.friendQuest!.quest.id}/claim`).set(a.auth).expect(201);

      // A session that counted is removed: the shared quest reopens for both.
      await t.api().delete(`/api/v1/activities/${runs[0]!.activity.id}`).set(b.auth).expect(200);
      expect((await board(a)).friendQuest?.quest).toMatchObject({ status: 'active', progress: 5 });
      expect((await board(b)).friendQuest?.quest).toMatchObject({ status: 'active', progress: 5 });
    });

    it('never pairs friends who keep their recognition private', async () => {
      const a = await createAthlete(t, 'Open');
      const b = await createAthlete(t, 'Closed');
      await t.api().patch('/api/v1/me/profile').set(b.auth).send({ publicRecognition: false }).expect(200);
      await befriend(a, b);
      expect((await board(a)).friendQuest).toBeNull();
      expect((await board(b)).friendQuest).toBeNull();
    });
  });
});
