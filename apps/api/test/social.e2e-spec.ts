import { ago, createAthlete, createTestApp, localDay, log, makeAdmin, overview, resetData, run, type Athlete, type TestApp } from './helpers.js';

describe('social systems', () => {
  let t: TestApp;
  let ana: Athlete;
  let bruno: Athlete;
  let carla: Athlete;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    ana = await createAthlete(t, 'Ana', { disciplines: [{ key: 'running', isPrimary: true }] });
    bruno = await createAthlete(t, 'Bruno', { disciplines: [{ key: 'running', isPrimary: true }] });
    carla = await createAthlete(t, 'Carla');
  });
  afterAll(() => t.close());

  describe('friends', () => {
    it('requests, accepts and lists friends; only the addressee can answer', async () => {
      await t.api().post('/api/v1/friends/requests').set(ana.auth).send({ userId: ana.id }).expect(400);
      await t.api().post('/api/v1/friends/requests').set(ana.auth).send({ userId: bruno.id }).expect(201);
      await t.api().post('/api/v1/friends/requests').set(ana.auth).send({ userId: bruno.id }).expect(409);
      const incoming = (await t.api().get('/api/v1/friends').set(bruno.auth).expect(200)).body.incoming;
      expect(incoming).toHaveLength(1);
      // Neither the sender nor a third party can accept on Bruno's behalf.
      await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(ana.auth).expect(404);
      await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(carla.auth).expect(404);
      await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(bruno.auth).expect(200);
      const friends = (await t.api().get('/api/v1/friends').set(ana.auth).expect(200)).body.friends;
      expect(friends.map((f: { player: { userId: string } }) => f.player.userId)).toEqual([bruno.id]);
    });

    it('finds characters by name, except those who opted out of visibility', async () => {
      const name = (await overview(t, bruno)).character.name as string;
      const found = (await t.api().get(`/api/v1/players/search?q=${encodeURIComponent(name.slice(0, 5))}`).set(ana.auth).expect(200)).body.players;
      expect(found.some((p: { userId: string }) => p.userId === bruno.id)).toBe(true);
      // Search shows the default portrait, never a profile photo.
      expect(found.every((p: { photoUrl: string | null }) => p.photoUrl === null)).toBe(true);
      await t.api().patch('/api/v1/me/profile').set(bruno.auth).send({ leaderboardVisible: false }).expect(200);
      const hidden = (await t.api().get(`/api/v1/players/search?q=${encodeURIComponent(name.slice(0, 5))}`).set(ana.auth).expect(200)).body.players;
      expect(hidden.some((p: { userId: string }) => p.userId === bruno.id)).toBe(false);
      await t.api().patch('/api/v1/me/profile').set(bruno.auth).send({ leaderboardVisible: true }).expect(200);
    });

    it('never lists athletes under 18', async () => {
      const name = (await overview(t, bruno)).character.name as string;
      const listed = async () => ((await t.api().get('/api/v1/players/search').query({ q: name }).set(ana.auth).expect(200)).body.players as { userId: string }[]).some((p) => p.userId === bruno.id);
      const year = new Date().getUTCFullYear();
      await t.api().patch('/api/v1/me/profile').set(bruno.auth).send({ birthYear: year - 17 }).expect(200);
      expect(await listed()).toBe(false);
      await t.api().patch('/api/v1/me/profile').set(bruno.auth).send({ birthYear: year - 18 }).expect(200);
      expect(await listed()).toBe(true);
      await t.api().patch('/api/v1/me/profile').set(bruno.auth).send({ birthYear: 1995 }).expect(200);
    });

    it('lists names that start with the query before other matches', async () => {
      const name = (await overview(t, carla)).character.name as string;
      const q = name.slice(0, 3);
      const found = (await t.api().get('/api/v1/players/search').query({ q }).set(ana.auth).expect(200)).body.players as { name: string }[];
      const firstOther = found.findIndex((p) => !p.name.toLowerCase().startsWith(q.toLowerCase()));
      const lastPrefix = found.map((p) => p.name.toLowerCase().startsWith(q.toLowerCase())).lastIndexOf(true);
      expect(lastPrefix).toBeGreaterThanOrEqual(0);
      if (firstOther !== -1) expect(lastPrefix).toBeLessThan(firstOther);
    });

    it('a declined request stays sent to its sender and cannot be repeated for 30 days', async () => {
      await t.api().post('/api/v1/friends/requests').set(carla.auth).send({ userId: bruno.id }).expect(201);
      const incoming = (await t.api().get('/api/v1/friends').set(bruno.auth).expect(200)).body.incoming;
      await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/decline`).set(bruno.auth).expect(200);
      const notified = () => t.prisma.notification.count({ where: { userId: bruno.id, title: 'Friend request' } });
      const before = await notified();

      // Carla still sees it as sent; Bruno no longer sees it at all.
      const sent = (await t.api().get('/api/v1/friends').set(carla.auth).expect(200)).body.outgoing;
      expect(sent.map((r: { player: { userId: string } }) => r.player.userId)).toEqual([bruno.id]);
      expect((await t.api().get('/api/v1/friends').set(bruno.auth).expect(200)).body.incoming).toHaveLength(0);
      expect((await t.api().get(`/api/v1/players/${bruno.id}`).set(carla.auth).expect(200)).body.friendship).toMatchObject({ status: 'pending', outgoing: true });
      expect((await t.api().get(`/api/v1/players/${carla.id}`).set(bruno.auth).expect(200)).body.friendship).toBeNull();

      // Asking again, or cancelling and asking again, never reaches Bruno.
      await t.api().post('/api/v1/friends/requests').set(carla.auth).send({ userId: bruno.id }).expect(409);
      await t.api().delete(`/api/v1/friends/${bruno.id}`).set(carla.auth).expect(204);
      expect((await t.api().get('/api/v1/friends').set(carla.auth).expect(200)).body.outgoing).toHaveLength(0);
      await t.api().post('/api/v1/friends/requests').set(carla.auth).send({ userId: bruno.id }).expect(201);
      expect((await t.api().get('/api/v1/friends').set(carla.auth).expect(200)).body.outgoing).toHaveLength(1);
      expect((await t.api().get('/api/v1/friends').set(bruno.auth).expect(200)).body.incoming).toHaveLength(0);
      expect(await notified()).toBe(before);

      // Bruno can still reach out himself.
      await t.api().post('/api/v1/friends/requests').set(bruno.auth).send({ userId: carla.id }).expect(201);
      expect((await t.api().get('/api/v1/friends').set(carla.auth).expect(200)).body.incoming).toHaveLength(1);
      await t.api().delete(`/api/v1/friends/${carla.id}`).set(bruno.auth).expect(204);

      // Once the cooldown is over, a new request goes through.
      await t.api().post('/api/v1/friends/requests').set(carla.auth).send({ userId: bruno.id }).expect(201);
      const fresh = (await t.api().get('/api/v1/friends').set(bruno.auth).expect(200)).body.incoming;
      await t.api().post(`/api/v1/friends/requests/${fresh[0].id}/decline`).set(bruno.auth).expect(200);
      await t.prisma.friendship.updateMany({ where: { requesterId: carla.id, addresseeId: bruno.id }, data: { respondedAt: ago(31) } });
      expect((await t.api().get('/api/v1/friends').set(carla.auth).expect(200)).body.outgoing).toHaveLength(0);
      await t.api().post('/api/v1/friends/requests').set(carla.auth).send({ userId: bruno.id }).expect(201);
      expect((await t.api().get('/api/v1/friends').set(bruno.auth).expect(200)).body.incoming).toHaveLength(1);
      await t.api().delete(`/api/v1/friends/${bruno.id}`).set(carla.auth).expect(204);
    });
  });

  describe('guilds', () => {
    let guildId: string;

    it('founds a guild, with the founder as leader', async () => {
      const res = (await t.api().post('/api/v1/guilds').set(ana.auth).send({ name: 'Ridge Lanterns', tag: 'rdge', description: 'We climb at dawn.', isOpen: false }).expect(201)).body;
      guildId = res.guild.id;
      expect(res).toMatchObject({ myRole: 'leader', guild: { name: 'Ridge Lanterns', tag: 'RDGE', level: 1, isOpen: false } });
      expect(res.guild.inviteCode).toMatch(/^[0-9A-F]{10}$/);
      // A climber may belong to several guilds.
      const second = (await t.api().post('/api/v1/guilds').set(ana.auth).send({ name: 'Second Guild', tag: 'SEC' }).expect(201)).body.guild.id;
      const mine = (await t.api().get('/api/v1/guilds/mine').set(ana.auth).expect(200)).body;
      expect(mine.guilds.map((g: { id: string }) => g.id)).toEqual([guildId, second]);
      expect(mine.guilds[0]).toMatchObject({ myRole: 'leader', name: 'Ridge Lanterns' });
      await t.api().post('/api/v1/guilds/leave').set(ana.auth).expect(400); // ambiguous with two guilds
      await t.api().post(`/api/v1/guilds/${second}/leave`).set(ana.auth).expect(204);
      expect((await t.api().get('/api/v1/guilds/mine').set(ana.auth).expect(200)).body.guilds).toHaveLength(1);
      await t.api().post('/api/v1/guilds').set(bruno.auth).send({ name: 'ridge lanterns', tag: 'ZZZ' }).expect(409);
    });

    it('a closed guild needs its invite code; members see no code', async () => {
      await t.api().post(`/api/v1/guilds/${guildId}/join`).set(bruno.auth).send({}).expect(403);
      await t.api().post(`/api/v1/guilds/${guildId}/join`).set(bruno.auth).send({ inviteCode: 'WRONG' }).expect(403);
      const code = (await t.api().get(`/api/v1/guilds/${guildId}`).set(ana.auth).expect(200)).body.guild.inviteCode;
      const joined = (await t.api().post(`/api/v1/guilds/${guildId}/join`).set(bruno.auth).send({ inviteCode: code }).expect(201)).body;
      expect(joined.myRole).toBe('member');
      expect(joined.guild.inviteCode).toBeUndefined();
      expect(joined.members).toHaveLength(2);
      // An outsider can see the public profile but not the code.
      expect((await t.api().get(`/api/v1/guilds/${guildId}`).set(carla.auth).expect(200)).body.guild.inviteCode).toBeUndefined();
      // Joining notified the leader and unlocked the achievement.
      const notes = (await t.api().get('/api/v1/notifications').set(ana.auth).expect(200)).body.items;
      expect(notes.some((n: { category: string; body: string }) => n.category === 'guild' && /joined the guild/.test(n.body))).toBe(true);
      const achievements = (await t.api().get('/api/v1/achievements').set(bruno.auth).expect(200)).body.items;
      expect(achievements.find((x: { key: string }) => x.key === 'banner').unlockedAt).not.toBeNull();
    });

    it('guild progression comes from XP members earn after joining, and feeds collective quests', async () => {
      await log(t, bruno, run(0, 6, 40));
      const detail = (await t.api().get(`/api/v1/guilds/${guildId}`).set(ana.auth).expect(200)).body;
      const brunoRow = detail.members.find((m: { player: { userId: string } }) => m.player.userId === bruno.id);
      expect(brunoRow.contributionXp).toBeGreaterThanOrEqual(60);
      expect(detail.guild.xp).toBeGreaterThanOrEqual(60);
      const road = detail.quests.find((q: { key: string }) => q.key === 'guild_shared_road');
      // Goals are written for ten members and scaled: two members face the three-member floor, 45 of 150 km.
      expect(road).toMatchObject({ progress: 6, target: 45 });
      const collective = (await t.api().get('/api/v1/quests').set(bruno.auth).expect(200)).body.collective;
      expect(collective.find((q: { key: string }) => q.key === 'guild_forty_sessions')).toMatchObject({ scope: 'guild', myContribution: 1, contributors: 1, target: 12 });
      // Only the guild's two chosen goals are listed, not every guild goal.
      expect(collective.filter((q: { scope: string }) => q.scope === 'guild')).toHaveLength(2);
    });

    it('only leaders manage the guild; officers can remove members but not each other', async () => {
      await t.api().patch(`/api/v1/guilds/${guildId}`).set(bruno.auth).send({ description: 'Hijacked' }).expect(403);
      await t.api().patch(`/api/v1/guilds/${guildId}`).set(carla.auth).send({ description: 'Hijacked' }).expect(404);
      await t.api().post(`/api/v1/guilds/${guildId}/members/${ana.id}/role`).set(bruno.auth).send({ role: 'member' }).expect(403);
      await t.api().delete(`/api/v1/guilds/${guildId}/members/${ana.id}`).set(bruno.auth).expect(403);

      await t.api().patch(`/api/v1/guilds/${guildId}`).set(ana.auth).send({ isOpen: true }).expect(200);
      await t.api().post(`/api/v1/guilds/${guildId}/join`).set(carla.auth).send({}).expect(201);
      await t.api().post(`/api/v1/guilds/${guildId}/members/${bruno.id}/role`).set(ana.auth).send({ role: 'officer' }).expect(201);
      await t.api().delete(`/api/v1/guilds/${guildId}/members/${ana.id}`).set(bruno.auth).expect(403); // not the leader
      await t.api().delete(`/api/v1/guilds/${guildId}/members/${carla.id}`).set(bruno.auth).expect(204);
      expect((await t.api().get('/api/v1/guilds/mine').set(carla.auth).expect(200)).body.guilds).toEqual([]);
    });

    it('when the leader leaves, leadership passes on and contributed XP stays with the guild', async () => {
      const before = (await t.api().get(`/api/v1/guilds/${guildId}`).set(bruno.auth).expect(200)).body.guild.xp;
      await t.api().post('/api/v1/guilds/leave').set(ana.auth).expect(204);
      const after = (await t.api().get(`/api/v1/guilds/${guildId}`).set(bruno.auth).expect(200)).body;
      expect(after.myRole).toBe('leader');
      expect(after.guild.xp).toBe(before);
      expect(after.members).toHaveLength(1);
      const list = (await t.api().get('/api/v1/guilds').set(carla.auth).expect(200)).body.guilds;
      expect(list[0]).toMatchObject({ name: 'Ridge Lanterns', members: 1, position: 1 });
    });

    it('the last member leaving dissolves the guild', async () => {
      await t.api().post('/api/v1/guilds/leave').set(bruno.auth).expect(204);
      await t.api().get(`/api/v1/guilds/${guildId}`).set(bruno.auth).expect(404);
    });
  });

  describe('rivalries', () => {
    let rivalryId: string;

    it('challenges another athlete; nothing starts until they accept', async () => {
      await t.api().post('/api/v1/rivalries').set(ana.auth).send({ opponentId: ana.id, metric: 'xp', durationDays: 7 }).expect(400);
      await t.api().post('/api/v1/rivalries').set(ana.auth).send({ opponentId: bruno.id, metric: 'xp', durationDays: 3 }).expect(400);
      await t.api().post('/api/v1/rivalries').set(ana.auth).send({ opponentId: bruno.id, metric: 'discipline_minutes', durationDays: 7 }).expect(400); // needs a discipline
      const res = (await t.api().post('/api/v1/rivalries').set(ana.auth).send({ opponentId: bruno.id, metric: 'discipline_minutes', disciplineKey: 'running', durationDays: 7, message: 'To the ridge?' }).expect(201)).body;
      rivalryId = res.id;
      expect(res).toMatchObject({ status: 'pending', iChallenged: true, metricName: 'Practice' });
      await t.api().post('/api/v1/rivalries').set(bruno.auth).send({ opponentId: ana.id, metric: 'xp', durationDays: 7 }).expect(409); // already open between them
      const incoming = (await t.api().get('/api/v1/rivalries').set(bruno.auth).expect(200)).body.incoming;
      expect(incoming).toHaveLength(1);
      const note = (await t.api().get('/api/v1/notifications').set(bruno.auth).expect(200)).body.items.find((n: { category: string }) => n.category === 'rivalry');
      expect(note.title).toBe('A rival steps forward');
    });

    it('is private to its two athletes, and only the challenged one can accept', async () => {
      await t.api().get(`/api/v1/rivalries/${rivalryId}`).set(carla.auth).expect(404);
      await t.api().post(`/api/v1/rivalries/${rivalryId}/accept`).set(carla.auth).expect(404);
      await t.api().post(`/api/v1/rivalries/${rivalryId}/accept`).set(ana.auth).expect(404);
      const accepted = (await t.api().post(`/api/v1/rivalries/${rivalryId}/accept`).set(bruno.auth).expect(200)).body;
      expect(accepted).toMatchObject({ status: 'active', notStarted: true });
      expect(accepted.narrative).toMatch(/the ledger decides/);
    });

    it('scores each side from their own records and settles when the window has closed everywhere', async () => {
      await log(t, ana, run(3, 8, 50));
      await log(t, ana, run(5, 5, 300)); // five hours counts as 120 minutes
      await log(t, bruno, run(4, 5, 30));
      // Move the window into the past: it covered eight days and closed two days ago.
      await t.prisma.rivalry.update({ where: { id: rivalryId }, data: { startsOn: localDay(9), endsOn: localDay(2) } });
      // Opening the rivalry list settles anything that is due.
      await t.api().get('/api/v1/rivalries').set(bruno.auth).expect(200);

      const mine = (await t.api().get(`/api/v1/rivalries/${rivalryId}`).set(ana.auth).expect(200)).body;
      expect(mine).toMatchObject({ status: 'completed', outcome: 'won', myScore: 170, rivalScore: 30 });
      // The detail screen's extras: the race day by day, the record between the two, the XP it paid.
      expect(mine).toMatchObject({ settling: false, xpEarned: 150, headToHead: { won: 1, lost: 0, drawn: 0 }, cheeredToday: false });
      expect(mine.daily).toHaveLength(8);
      expect(mine.daily.at(-1)).toMatchObject({ me: 170, rival: 30 });
      const theirs = (await t.api().get(`/api/v1/rivalries/${rivalryId}`).set(bruno.auth).expect(200)).body;
      expect(theirs).toMatchObject({ status: 'completed', outcome: 'lost', myScore: 30, rivalScore: 170 });

      // Winner and participant are both paid, once.
      const xp = await t.prisma.xpEntry.findMany({ where: { sourceType: 'rivalry', sourceId: rivalryId } });
      expect(xp.find((e) => e.userId === ana.id)!.amount).toBe(150);
      expect(xp.find((e) => e.userId === bruno.id)!.amount).toBe(50);

      const list = (await t.api().get('/api/v1/rivalries').set(ana.auth).expect(200)).body;
      expect(list.record).toEqual({ won: 1, lost: 0, drawn: 0 });
      expect(list.history).toHaveLength(1);
      const card = (await t.api().get(`/api/v1/players/${bruno.id}`).set(ana.auth).expect(200)).body;
      expect(card.headToHead).toEqual({ won: 1, lost: 0, drawn: 0 });
      // Both receive a result notification; the loser's is not a reproach.
      const note = (await t.api().get('/api/v1/notifications').set(bruno.auth).expect(200)).body.items.find((n: { title: string }) => n.title === 'Rivalry concluded');
      expect(note.body).toMatch(/The ledger stays open/);
      // Achievements follow on the next recalculation.
      await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ heightCm: 171 }).expect(200);
      const achievements = (await t.api().get('/api/v1/achievements').set(ana.auth).expect(200)).body.items;
      expect(achievements.find((x: { key: string }) => x.key === 'rivalry_victor').unlockedAt).not.toBeNull();
    });

    it('a live rivalry can be saluted once a day, and shows as settling after its last day', async () => {
      const r = (await t.api().post('/api/v1/rivalries').set(carla.auth).send({ opponentId: bruno.id, metric: 'active_days', durationDays: 7 }).expect(201)).body;
      await t.api().post(`/api/v1/rivalries/${r.id}/cheer`).set(carla.auth).expect(404); // not live yet
      await t.api().post(`/api/v1/rivalries/${r.id}/accept`).set(bruno.auth).expect(200);
      await t.api().post(`/api/v1/rivalries/${r.id}/cheer`).set(carla.auth).expect(200);
      await t.api().post(`/api/v1/rivalries/${r.id}/cheer`).set(carla.auth).expect(409);
      await t.api().post(`/api/v1/rivalries/${r.id}/cheer`).set(ana.auth).expect(404); // not theirs
      const inbox = (await t.api().get('/api/v1/notifications').set(bruno.auth).expect(200)).body.items;
      expect(inbox.some((n: { title: string }) => /salutes you/.test(n.title))).toBe(true);
      expect((await t.api().get(`/api/v1/rivalries/${r.id}`).set(carla.auth).expect(200)).body.cheeredToday).toBe(true);
      // The last UTC day has just ended: still active, shown as settling.
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      await t.prisma.rivalry.update({ where: { id: r.id }, data: { startsOn: new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 10), endsOn: yesterday } });
      const view = (await t.api().get(`/api/v1/rivalries/${r.id}`).set(carla.auth).expect(200)).body;
      if (view.status === 'active') expect(view.settling).toBe(true); // settles instead once the grace period is over
      await t.api().post(`/api/v1/rivalries/${r.id}/cancel`).set(carla.auth).expect(404);
      await t.prisma.rivalry.delete({ where: { id: r.id } });
    });

    it('a pending challenge can be declined or withdrawn', async () => {
      const r = (await t.api().post('/api/v1/rivalries').set(carla.auth).send({ opponentId: ana.id, metric: 'ascent', durationDays: 14 }).expect(201)).body;
      await t.api().post(`/api/v1/rivalries/${r.id}/cancel`).set(ana.auth).expect(404);
      await t.api().post(`/api/v1/rivalries/${r.id}/decline`).set(ana.auth).expect(200);
      const r2 = (await t.api().post('/api/v1/rivalries').set(carla.auth).send({ opponentId: ana.id, metric: 'ascent', durationDays: 14 }).expect(201)).body;
      expect((await t.api().post(`/api/v1/rivalries/${r2.id}/cancel`).set(carla.auth).expect(200)).body.status).toBe('cancelled');
    });
  });

  describe('challenges', () => {
    let challengeId: string;
    const body = (over: Record<string, unknown> = {}) => ({ scope: 'friends', title: 'Twenty before the snow', description: 'Run 20 km in two weeks.', objective: { kind: 'distance_km', filter: { typeKeys: ['running'] }, target: 20 }, durationDays: 14, ...over });

    it('refuses challenges that ask for unhealthy volume', async () => {
      const res = (await t.api().post('/api/v1/challenges').set(ana.auth).send(body({ scope: 'individual', durationDays: 7, objective: { kind: 'active_days', target: 7 } })).expect(400)).body;
      expect(res.code).toBe('unsafe_challenge');
      await t.api().post('/api/v1/challenges').set(ana.auth).send(body({ scope: 'individual', durationDays: 7, objective: { kind: 'distance_km', filter: { typeKeys: ['running'] }, target: 400 } })).expect(400);
      await t.api().post('/api/v1/challenges').set(ana.auth).send(body({ durationDays: 2, inviteUserIds: [bruno.id] })).expect(400);
    });

    it('holds targets to the challenge’s own length: never trivial, never impossible', async () => {
      const send = (over: Record<string, unknown>) => t.api().post('/api/v1/challenges').set(ana.auth).send(body({ scope: 'individual', ...over }));
      expect((await send({ durationDays: 7, objective: { kind: 'active_days', target: 1 } }).expect(400)).body.code).toBe('trivial_challenge');
      // A fortnight of water days cannot ask for 20, nor a fortnight of running for a month's distance.
      expect((await send({ durationDays: 14, objective: { kind: 'habit_days', habit: 'hydration_goal', target: 20 } }).expect(400)).body.code).toBe('unsafe_challenge');
      expect((await send({ durationDays: 14, objective: { kind: 'distance_km', filter: { typeKeys: ['running'] }, target: 300 } }).expect(400)).body.code).toBe('unsafe_challenge');
    });

    it('cannot be farmed: a finished challenge keeps its place, and creating is capped each week', async () => {
      const dana = await createAthlete(t, 'Dana');
      const mk = () => t.api().post('/api/v1/challenges').set(dana.auth).send(body({ scope: 'individual', durationDays: 7, objective: { kind: 'rest_days', target: 1 } }));
      for (let i = 0; i < 3; i++) await mk().expect(201);
      // Three running challenges, even if already complete, fill every place.
      const board = (await t.api().get('/api/v1/challenges').set(dana.auth).expect(200)).body;
      expect(board.capacity).toEqual({ used: 3, max: 3 });
      await mk().expect(409);
      await t.prisma.challengeParticipant.updateMany({ where: { userId: dana.id }, data: { status: 'completed' } });
      await mk().expect(409);
      // Free the places: the weekly creation cap still holds.
      await t.prisma.challenge.updateMany({ where: { creatorId: dana.id }, data: { endsOn: '2020-01-01' } });
      expect((await mk().expect(409)).body.message).toMatch(/a week/);
    });

    it('can start tomorrow and reports its state and creator', async () => {
      const erin = await createAthlete(t, 'Erin');
      const res = (await t.api().post('/api/v1/challenges').set(erin.auth).send(body({ scope: 'individual', startsIn: 1, durationDays: 7, objective: { kind: 'rest_days', target: 2 } })).expect(201)).body;
      expect(res.state).toBe('upcoming');
      expect(res.isCreator).toBe(true);
      expect(res.creator.userId).toBe(erin.id);
      expect(res.challenge.startsOn > localDay(0)).toBe(true);
    });

    it('friends-only challenges can only include friends', async () => {
      await t.api().post('/api/v1/challenges').set(ana.auth).send(body({ inviteUserIds: [carla.id] })).expect(403);
      await t.api().post('/api/v1/challenges').set(ana.auth).send(body({ inviteUserIds: [] })).expect(400);
      const res = (await t.api().post('/api/v1/challenges').set(ana.auth).send(body({ inviteUserIds: [bruno.id], rewardXp: 100_000 })).expect(201)).body;
      challengeId = res.challenge.id;
      expect(res.challenge.rewardXp).toBe(50); // fixed by the server, whatever the client sends
      expect(res.myStatus).toBe('joined');
    });

    it('is invisible to outsiders; the invited friend can join', async () => {
      await t.api().get(`/api/v1/challenges/${challengeId}`).set(carla.auth).expect(404);
      await t.api().post(`/api/v1/challenges/${challengeId}/join`).set(carla.auth).expect(404);
      const invitations = (await t.api().get('/api/v1/challenges').set(bruno.auth).expect(200)).body.invitations;
      expect(invitations.map((c: { id: string }) => c.id)).toEqual([challengeId]);
      const joined = (await t.api().post(`/api/v1/challenges/${challengeId}/join`).set(bruno.auth).expect(200)).body;
      expect(joined.myStatus).toBe('joined');
      expect(joined.standings).toHaveLength(2);
    });

    it('tracks progress from real activities and pays on completion', async () => {
      await log(t, bruno, run(0, 12, 70, {}, 5));
      let view = (await t.api().get(`/api/v1/challenges/${challengeId}`).set(bruno.auth).expect(200)).body;
      expect(view).toMatchObject({ myStatus: 'joined', myProgress: 18 }); // 6 km from this morning + 12 km
      const done = await log(t, bruno, { ...run(0, 9, 55, {}, 3) });
      // The event names the goal, so the celebration shows the right medal.
      expect(done.progress.events.find((e: { type: string }) => e.type === 'challenge_completed')?.payload).toMatchObject({ challengeId, kind: 'distance_km' });
      view = (await t.api().get(`/api/v1/challenges/${challengeId}`).set(bruno.auth).expect(200)).body;
      expect(view).toMatchObject({ myStatus: 'completed', myProgress: 20 });
      expect(typeof view.myCompletedAt).toBe('string');
      // The trophy room's medal carries what the share card shows.
      const room = (await t.api().get(`/api/v1/players/${bruno.id}/trophies`).set(bruno.auth).expect(200)).body;
      expect(room.challenges.find((c: { id: string }) => c.id === challengeId)).toMatchObject({ progress: 20, objective: { kind: 'distance_km' } });
      expect(view.standings[0]).toMatchObject({ position: 1, isMe: true, completed: true });
      expect(await t.prisma.xpEntry.count({ where: { userId: bruno.id, sourceType: 'challenge', sourceId: challengeId } })).toBe(1);

      // Deleting the run that completed it takes the reward back.
      const removed = (await t.api().delete(`/api/v1/activities/${done.activity.id}`).set(bruno.auth).expect(200)).body;
      expect(removed.progress.events.some((e: { type: string }) => e.type === 'challenge_reward_revoked')).toBe(true);
      expect(await t.prisma.xpEntry.count({ where: { userId: bruno.id, sourceType: 'challenge', sourceId: challengeId } })).toBe(0);
    });

    it('community events are created by staff and open to everyone', async () => {
      const admin = await makeAdmin(t, 'Herald');
      const event = (await t.api().post('/api/v1/admin/challenges').set(admin.auth).send({ title: 'The Thaw Run', description: 'Thirty kilometres as the snow goes.', objective: { kind: 'distance_km', filter: { typeKeys: ['running', 'walking'] }, target: 30 }, durationDays: 21, rewardXp: 200 }).expect(201)).body;
      const discover = (await t.api().get('/api/v1/challenges').set(carla.auth).expect(200)).body.discover;
      expect(discover.map((c: { id: string }) => c.id)).toContain(event.id);
      await t.api().post(`/api/v1/challenges/${event.id}/join`).set(carla.auth).expect(200);
      await t.api().post(`/api/v1/challenges/${event.id}/join`).set(carla.auth).expect(409);
    });
  });

  describe('leaderboards, realms and heroes', () => {
    it('ranks only ratings that rest on enough evidence, inside a bracket', async () => {
      // Ana earns a rated profile; Carla has logged nothing measurable.
      for (const [typeKey, rawValue] of [['run_5k', 1300], ['vertical_jump', 55], ['max_pushups', 40], ['t_test', 10.4]] as const) {
        await t.api().post('/api/v1/assessments').set(ana.auth).send({ typeKey, rawValue, measuredAt: ago(9) }).expect(201);
        await t.api().post('/api/v1/assessments').set(ana.auth).send({ typeKey, rawValue }).expect(201);
      }
      expect((await overview(t, ana)).character.powerConfidence).toMatch(/developing|established/);

      const board = (await t.api().get('/api/v1/leaderboards?metric=overall_power').set(ana.auth).expect(200)).body;
      expect(board.bracket.key).toBe(board.me.bracket);
      expect(board.entries.some((e: { isMe: boolean }) => e.isMe)).toBe(true);
      expect(board.entries.some((e: { player: { userId: string } }) => e.player.userId === carla.id)).toBe(false);
      expect(board.me.position).toBeGreaterThanOrEqual(1);
      expect(board.metric.usesCurrentCapability).toBe(true);

      const carlaView = (await t.api().get('/api/v1/leaderboards?metric=overall_power').set(carla.auth).expect(200)).body;
      expect(carlaView.me.position).toBeNull();
      expect(carlaView.me.note).toMatch(/provisional/);
    });

    it('shows who is around you, the gap to the next place and movement since an earlier week', async () => {
      const board = (await t.api().get('/api/v1/leaderboards?metric=overall_power').set(ana.auth).expect(200)).body;
      expect(board.total).toBeGreaterThanOrEqual(board.me.position);
      expect(board.around.some((e: { isMe: boolean }) => e.isMe)).toBe(true);
      expect(board.around.length).toBeLessThanOrEqual(5);
      if (board.me.position === 1) expect(board.me.next).toBeNull();
      else expect(board.me.next.gap).toBeGreaterThanOrEqual(0);
      // First look this week: stored, nothing to compare with yet.
      expect(board.me.movement).toBeNull();
      const snap = await t.prisma.leaderboardSnapshot.findFirstOrThrow({ where: { userId: ana.id } });
      expect(snap.position).toBe(board.me.position);
      // An earlier week where Ana stood four places lower.
      await t.prisma.leaderboardSnapshot.create({ data: { ...snap, weekStart: '2020-01-06', position: snap.position + 4, createdAt: undefined } });
      const later = (await t.api().get('/api/v1/leaderboards?metric=overall_power').set(ana.auth).expect(200)).body;
      expect(later.me.movement).toEqual({ places: 4, since: '2020-01-06' });

      const weekly = (await t.api().get('/api/v1/leaderboards?metric=weekly_xp').set(ana.auth).expect(200)).body;
      expect(weekly.weekEnds).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(weekly.me.movement).toBeNull();
      // Your own positions come with your data export.
      const exported = (await t.api().get('/api/v1/me/export').set(ana.auth).expect(200)).body;
      expect(exported.leaderboardPositions.length).toBeGreaterThanOrEqual(2);
    });

    it('offers progress, discipline and legacy boards, and friends scope', async () => {
      const weekly = (await t.api().get('/api/v1/leaderboards?metric=weekly_xp').set(ana.auth).expect(200)).body;
      expect(weekly.entries.length).toBeGreaterThan(0);
      const legacy = (await t.api().get('/api/v1/leaderboards?metric=legacy_mastery&discipline=running').set(ana.auth).expect(200)).body;
      expect(legacy.metric.usesCurrentCapability).toBe(false);
      expect(legacy.entries.length).toBeGreaterThan(0);
      const spec = (await t.api().get('/api/v1/leaderboards?metric=specialization_power&universe=the_long_road').set(ana.auth).expect(200)).body;
      expect(spec.discipline.key).toBe('running');
      const friends = (await t.api().get('/api/v1/leaderboards?metric=weekly_xp&scope=friends').set(ana.auth).expect(200)).body;
      expect(friends.entries.every((e: { player: { userId: string } }) => [ana.id, bruno.id].includes(e.player.userId))).toBe(true);
      await t.api().get('/api/v1/leaderboards?metric=overall_power&scope=guild').set(ana.auth).expect(400);
      await t.api().get('/api/v1/leaderboards?metric=specialization_power&universe=ironhold&discipline=running').set(ana.auth).expect(400);
      await t.api().get('/api/v1/leaderboards?metric=vibes').set(ana.auth).expect(400);
    });

    it('athletes who hide themselves are never listed', async () => {
      await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ leaderboardVisible: false }).expect(200);
      const board = (await t.api().get('/api/v1/leaderboards?metric=overall_power').set(bruno.auth).expect(200)).body;
      expect(board.entries.some((e: { player: { userId: string } }) => e.player.userId === ana.id)).toBe(false);
      await t.api().patch('/api/v1/me/profile').set(ana.auth).send({ leaderboardVisible: true }).expect(200);
    });

    it('lists realms with membership by discipline', async () => {
      const universes = (await t.api().get('/api/v1/universes').set(ana.auth).expect(200)).body.universes;
      expect(universes).toHaveLength(5);
      expect(universes.find((u: { key: string }) => u.key === 'common_realm')).toMatchObject({ isDefault: true, member: true, isHome: true });
      expect(universes.find((u: { key: string }) => u.key === 'the_long_road').member).toBe(true);
      expect(universes.find((u: { key: string }) => u.key === 'the_circle').member).toBe(false);
    });

    it('compares the athlete with fictional hero benchmarks, attribute by attribute', async () => {
      const res = (await t.api().get('/api/v1/heroes').set(ana.auth).expect(200)).body;
      expect(res.heroes).toHaveLength(6);
      const ysolde = res.heroes.find((h: { key: string }) => h.key === 'ysolde');
      const endurance = ysolde.comparison.find((c: { key: string }) => c.key === 'endurance');
      expect(endurance.hero).toBe(97);
      expect(endurance.you).not.toBeNull();
      expect(endurance.ratio).toBeLessThan(1);
      expect(ysolde.comparison.find((c: { key: string }) => c.key === 'mobility').you).toBeNull(); // unassessed is not zero
      expect(ysolde.assessed).toBeGreaterThanOrEqual(res.minAssessed); // four tests: enough for a shape match
      expect(ysolde.resemblance).toBeGreaterThanOrEqual(0);
      expect(ysolde.progress).toBeGreaterThan(0);
      expect(ysolde.tier).toBe('elite');
      expect(res.closest).not.toBeNull();
      expect(res.notice).toMatch(/fictional/);
    });
  });

  describe('notifications', () => {
    it('lists, reads and respects preferences', async () => {
      const list = (await t.api().get('/api/v1/notifications').set(bruno.auth).expect(200)).body;
      expect(list.unread).toBeGreaterThan(0);
      await t.api().post('/api/v1/notifications/read-all').set(bruno.auth).expect(204);
      expect((await t.api().get('/api/v1/notifications?unread=true').set(bruno.auth).expect(200)).body.items).toHaveLength(0);

      const prefs = (await t.api().get('/api/v1/notifications/preferences').set(bruno.auth).expect(200)).body.preferences;
      expect(prefs.find((p: { category: string }) => p.category === 'quest')).toMatchObject({ inApp: true, push: false }); // routine updates stay in-app by default
      await t.api().put('/api/v1/notifications/preferences').set(bruno.auth).send({ preferences: [{ category: 'rivalry', inApp: false, push: false }] }).expect(200);
      await t.api().post('/api/v1/rivalries').set(carla.auth).send({ opponentId: bruno.id, metric: 'xp', durationDays: 7 }).expect(201);
      const after = (await t.api().get('/api/v1/notifications?unread=true').set(bruno.auth).expect(200)).body.items;
      expect(after.some((n: { category: string }) => n.category === 'rivalry')).toBe(false);
    });

    it('registers a device token for whoever is signed in on that device', async () => {
      const token = 'ExponentPushToken[test-device-token]';
      await t.api().post('/api/v1/notifications/push-token').set(ana.auth).send({ token, platform: 'ios' }).expect(204);
      await t.api().post('/api/v1/notifications/push-token').set(bruno.auth).send({ token, platform: 'ios' }).expect(204);
      const rows = await t.prisma.pushToken.findMany({ where: { token } });
      expect(rows).toHaveLength(1);
      expect(rows[0]!.userId).toBe(bruno.id);
      await t.api().delete('/api/v1/notifications/push-token').set(ana.auth).send({ token }).expect(204); // not Ana's any more
      expect(await t.prisma.pushToken.count({ where: { token } })).toBe(1);
    });
  });
});
