import { addDays, GUILD_REWARDS, weekStart } from '@ascensis/engine';
import { ProgressionService } from '../src/modules/progression/progression.service.js';
import { GuildSeasonService } from '../src/modules/social/guild-season.service.js';
import { createAthlete, createTestApp, localDay, log, resetData, run, type Athlete, type TestApp } from './helpers.js';

/** Days back from the athletes' today to the given local date. */
const daysBack = (date: string) => Math.round((Date.parse(localDay(0)) - Date.parse(date)) / 86_400_000);

describe('guilds: the weekly loop', () => {
  let t: TestApp;
  let lead: Athlete;
  let officer: Athlete;
  let member: Athlete;
  let outsider: Athlete;
  let guildId: string;

  const api = () => t.api();
  const detail = async (who: Athlete, id = guildId) => (await api().get(`/api/v1/guilds/${id}`).set(who.auth).expect(200)).body;

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
    lead = await createAthlete(t, 'Lead', { disciplines: [{ key: 'running', isPrimary: true }] });
    officer = await createAthlete(t, 'Officer');
    member = await createAthlete(t, 'Member');
    outsider = await createAthlete(t, 'Outsider', { disciplines: [{ key: 'running', isPrimary: true }] });
  });
  afterAll(() => t.close());

  it('founds a guild with a focus, and the directory filters and suggests it', async () => {
    const created = (await api().post('/api/v1/guilds').set(lead.auth).send({ name: 'Dawn Runners', tag: 'DAWN', focus: ['running', 'general'], country: 'pt', language: 'PT' }).expect(201)).body;
    guildId = created.guild.id;
    expect(created.guild).toMatchObject({ focus: ['running', 'general'], country: 'PT', language: 'pt', frame: 'plain', memberLimit: 25, league: { tier: 1, name: 'Bronze' } });
    await api().post('/api/v1/guilds').set(officer.auth).send({ name: 'Quiet Lifters', tag: 'LIFT', focus: ['strength'] }).expect(201);
    await api().post('/api/v1/guilds').set(member.auth).send({ name: 'Bad Focus', tag: 'BAD', focus: ['knitting'] }).expect(400);

    const byFocus = (await api().get('/api/v1/guilds?focus=running').set(outsider.auth).expect(200)).body.guilds;
    expect(byFocus.map((g: { name: string }) => g.name)).toEqual(['Dawn Runners']);
    expect((await api().get('/api/v1/guilds?country=PT').set(outsider.auth).expect(200)).body.guilds).toHaveLength(1);
    expect((await api().get('/api/v1/guilds?sort=active').set(outsider.auth).expect(200)).body.guilds[0]).toHaveProperty('sessionsPerMemberWeek');

    // A runner is pointed at the running guild first, with the reason.
    const suggested = (await api().get('/api/v1/guilds/suggested').set(outsider.auth).expect(200)).body.guilds;
    expect(suggested[0]).toMatchObject({ name: 'Dawn Runners', reason: 'Trains running' });

    // Everyone sees the guild's share page link; the page names it and says where to find it.
    const shareUrl = (await detail(outsider)).guild.shareUrl;
    expect(shareUrl).toMatch(/\/api\/v1\/g\/dawn$/);
    const page = await api().get(new URL(shareUrl).pathname).expect(200);
    expect(page.text).toContain('Dawn Runners [DAWN]');
    await api().get(new URL(shareUrl).pathname).set('user-agent', 'Slackbot-LinkExpanding 1.0').expect(200);
    // A link-preview bot is not a person: only the first visit counts.
    expect((await t.prisma.guild.findUniqueOrThrow({ where: { id: guildId }, select: { shareTaps: true } })).shareTaps).toBe(1);
    expect(page.text).toContain('search for DAWN under Social');
    expect((await api().get(new URL(shareUrl).pathname).set('accept-language', 'pt-PT').expect(200)).text).toContain('Foste convidado para a guild Dawn Runners [DAWN]');
    expect((await api().get('/api/v1/g/nope').expect(200)).text).not.toContain('invited to the guild');

    await api().post(`/api/v1/guilds/${guildId}/join`).set(officer.auth).send({}).expect(201);
    await api().post(`/api/v1/guilds/${guildId}/join`).set(member.auth).send({}).expect(201);
    await api().post(`/api/v1/guilds/${guildId}/members/${officer.id}/role`).set(lead.auth).send({ role: 'officer' }).expect(201);
  });

  it('lets the leader pick the week’s goals: now if nobody started, otherwise from Monday', async () => {
    const options = (await api().get(`/api/v1/guilds/${guildId}/goal-options`).set(lead.auth).expect(200)).body;
    expect(options.options.length).toBeGreaterThanOrEqual(6);
    // Three members meet the three-member floor: 40 sessions for ten becomes 12.
    expect(options.options.find((o: { key: string }) => o.key === 'guild_forty_sessions').target).toBe(12);
    await api().get(`/api/v1/guilds/${guildId}/goal-options`).set(member.auth).expect(403);

    await api().patch(`/api/v1/guilds/${guildId}`).set(lead.auth).send({ goalKeys: ['guild_long_hours', 'guild_long_hours'] }).expect(400);
    await api().patch(`/api/v1/guilds/${guildId}`).set(lead.auth).send({ goalKeys: ['guild_long_hours', 'daily_move'] }).expect(400);
    const now = (await api().patch(`/api/v1/guilds/${guildId}`).set(lead.auth).send({ goalKeys: ['guild_long_hours', 'guild_shared_road'] }).expect(200)).body;
    expect(now.goals).toMatchObject({ current: ['guild_long_hours', 'guild_shared_road'], pending: null });
    expect(now.quests.map((q: { key: string }) => q.key)).toEqual(['guild_long_hours', 'guild_shared_road']);

    await log(t, member, run(0, 5, 30));
    const later = (await api().patch(`/api/v1/guilds/${guildId}`).set(lead.auth).send({ goalKeys: ['guild_forty_sessions', 'guild_recovery'] }).expect(200)).body;
    expect(later.goals.current).toEqual(['guild_long_hours', 'guild_shared_road']);
    expect(later.goals.pending).toEqual({ keys: ['guild_forty_sessions', 'guild_recovery'], from: addDays(weekStart(localDay(0)), 7) });
    const shared = later.quests.find((q: { key: string }) => q.key === 'guild_shared_road');
    expect(shared).toMatchObject({ progress: 5, target: 45, contributors: 1 });
  });

  it('shows this week together: who trained, the streak line and weekly XP', async () => {
    const d = await detail(lead);
    expect(d.week).toMatchObject({ trained: 1, members: 3, streakNeeded: 2, streakOn: false });
    const m = d.members.find((x: { player: { userId: string } }) => x.player.userId === member.id);
    expect(m.trainedThisWeek).toBe(true);
    expect(m.weekXp).toBeGreaterThan(0);
    // Outsiders see the guild, but not who trained, nor the chat link.
    const seen = await detail(outsider);
    expect(seen.members[0].trainedThisWeek).toBeUndefined();
    expect(seen.guild.chatUrl).toBeNull();
  });

  it('keeps perks cosmetic and earned: frames by level, safe chat links, officers may pin', async () => {
    await api().patch(`/api/v1/guilds/${guildId}`).set(lead.auth).send({ frame: 'crown' }).expect(403);
    await api().patch(`/api/v1/guilds/${guildId}`).set(lead.auth).send({ frame: 'nope' }).expect(400);
    await api().patch(`/api/v1/guilds/${guildId}`).set(lead.auth).send({ chatUrl: 'https://evil.example/join' }).expect(400);
    await api().patch(`/api/v1/guilds/${guildId}`).set(lead.auth).send({ chatUrl: 'https://chat.whatsapp.com/AbCdEf' }).expect(200);
    expect((await detail(member)).guild.chatUrl).toBe('https://chat.whatsapp.com/AbCdEf');

    await api().patch(`/api/v1/guilds/${guildId}`).set(officer.auth).send({ description: 'Officer edit' }).expect(403);
    await api().patch(`/api/v1/guilds/${guildId}`).set(officer.auth).send({ pinnedMessage: 'Long run Sunday 8am.' }).expect(200);
    await api().patch(`/api/v1/guilds/${guildId}`).set(member.auth).send({ pinnedMessage: 'Hijack' }).expect(403);
    const d = await detail(member);
    expect(d.guild.pinnedMessage).toBe('Long run Sunday 8am.');
    expect(d.unlocks.frames.find((f: { key: string }) => f.key === 'plain').unlocked).toBe(true);
    expect(d.unlocks.next.length).toBeGreaterThan(0);
  });

  it('invitation-only guilds take requests that leaders and officers answer', async () => {
    await api().patch(`/api/v1/guilds/${guildId}`).set(lead.auth).send({ isOpen: false }).expect(200);
    await api().post(`/api/v1/guilds/${guildId}/join`).set(outsider.auth).send({}).expect(403);
    const asked = (await api().post(`/api/v1/guilds/${guildId}/requests`).set(outsider.auth).send({ message: 'I run at 6am too.' }).expect(201)).body;
    expect(asked.myRequest).not.toBeNull();
    expect((await detail(lead)).pendingRequests).toBe(1);
    await api().get(`/api/v1/guilds/${guildId}/requests`).set(member.auth).expect(403);
    const listed = (await api().get(`/api/v1/guilds/${guildId}/requests`).set(officer.auth).expect(200)).body.requests;
    expect(listed[0]).toMatchObject({ message: 'I run at 6am too.', player: { userId: outsider.id } });
    const notes = (await api().get('/api/v1/notifications').set(lead.auth).expect(200)).body.items;
    expect(notes.some((n: { body: string }) => /asked to join/.test(n.body))).toBe(true);

    await api().post(`/api/v1/guilds/${guildId}/requests/${outsider.id}/accept`).set(officer.auth).expect(201);
    expect((await detail(outsider)).myRole).toBe('member');
    await api().patch(`/api/v1/guilds/${guildId}`).set(lead.auth).send({ isOpen: true }).expect(200);
    await api().post(`/api/v1/guilds/${guildId}/requests`).set(member.auth).send({}).expect(409); // already a member
  });

  it('leaders and officers invite friends already on Ascensis; accepting joins a closed guild', async () => {
    const friend = await createAthlete(t, 'Friend');
    const stranger = await createAthlete(t, 'Stranger');
    await t.prisma.friendship.create({ data: { requesterId: officer.id, addresseeId: friend.id, status: 'accepted' } });
    await t.prisma.friendship.create({ data: { requesterId: member.id, addresseeId: stranger.id, status: 'accepted' } });
    await api().patch(`/api/v1/guilds/${guildId}`).set(lead.auth).send({ isOpen: false }).expect(200);

    // Plain members cannot invite; officers see their friends and invite only them.
    await api().get(`/api/v1/guilds/${guildId}/invites`).set(member.auth).expect(403);
    await api().post(`/api/v1/guilds/${guildId}/invites`).set(member.auth).send({ userId: stranger.id }).expect(403);
    const options = (await api().get(`/api/v1/guilds/${guildId}/invites`).set(officer.auth).expect(200)).body;
    expect(options.friends).toEqual([expect.objectContaining({ status: 'available', player: expect.objectContaining({ userId: friend.id }) })]);
    await api().post(`/api/v1/guilds/${guildId}/invites`).set(officer.auth).send({ userId: stranger.id }).expect(404);
    const sent = (await api().post(`/api/v1/guilds/${guildId}/invites`).set(officer.auth).send({ userId: friend.id }).expect(201)).body;
    expect(sent.friends[0].status).toBe('invited');
    await api().post(`/api/v1/guilds/${guildId}/invites`).set(officer.auth).send({ userId: friend.id }).expect(201); // repeat: no second note
    const notes = (await api().get('/api/v1/notifications').set(friend.auth).expect(200)).body.items;
    expect(notes.filter((n: { body: string }) => /invited you to join/.test(n.body))).toHaveLength(1);

    // The invitee sees it on Guilds and on the guild page.
    const mine = (await api().get('/api/v1/guilds/mine').set(friend.auth).expect(200)).body;
    expect(mine.invites).toEqual([expect.objectContaining({ guild: expect.objectContaining({ id: guildId }), inviter: expect.objectContaining({ userId: officer.id }) })]);
    const page = await detail(friend);
    expect(page.myInvite).toMatchObject({ id: mine.invites[0].id, inviter: { userId: officer.id } });

    // Someone else cannot use it; the invitee accepts without the code.
    await api().post(`/api/v1/guilds/invites/${mine.invites[0].id}/accept`).set(stranger.auth).expect(404);
    const joined = (await api().post(`/api/v1/guilds/invites/${mine.invites[0].id}/accept`).set(friend.auth).expect(201)).body;
    expect(joined.myRole).toBe('member');
    expect((await api().get('/api/v1/guilds/mine').set(friend.auth).expect(200)).body.invites).toEqual([]);
    expect((await api().get('/api/v1/notifications').set(officer.auth).expect(200)).body.items.some((n: { body: string }) => /accepted your invite/.test(n.body))).toBe(true);
    expect((await api().get(`/api/v1/guilds/${guildId}/invites`).set(officer.auth).expect(200)).body.friends[0].status).toBe('member');
    await api().post(`/api/v1/guilds/${guildId}/invites`).set(officer.auth).send({ userId: friend.id }).expect(409);

    // Declining, withdrawing and lapsing.
    const other = await createAthlete(t, 'Other');
    await t.prisma.friendship.create({ data: { requesterId: lead.id, addresseeId: other.id, status: 'accepted' } });
    await api().post(`/api/v1/guilds/${guildId}/invites`).set(lead.auth).send({ userId: other.id }).expect(201);
    const inviteId = (await api().get('/api/v1/guilds/mine').set(other.auth).expect(200)).body.invites[0].id;
    await api().post(`/api/v1/guilds/invites/${inviteId}/decline`).set(other.auth).expect(204);
    await api().post(`/api/v1/guilds/invites/${inviteId}/accept`).set(other.auth).expect(404);
    await api().post(`/api/v1/guilds/${guildId}/invites`).set(lead.auth).send({ userId: other.id }).expect(201);
    await api().delete(`/api/v1/guilds/${guildId}/invites/${other.id}`).set(lead.auth).expect(200);
    expect((await api().get('/api/v1/guilds/mine').set(other.auth).expect(200)).body.invites).toEqual([]);
    await api().post(`/api/v1/guilds/${guildId}/invites`).set(lead.auth).send({ userId: other.id }).expect(201);
    await t.prisma.guildInvite.updateMany({ where: { inviteeId: other.id }, data: { createdAt: new Date(Date.now() - 15 * 86_400_000) } });
    expect((await api().get('/api/v1/guilds/mine').set(other.auth).expect(200)).body.invites).toEqual([]);

    // Old app builds have no invite panel: joining without the code, or asking to join, accepts the invite.
    await t.prisma.guildInvite.deleteMany({ where: { inviteeId: other.id } });
    await api().post(`/api/v1/guilds/${guildId}/invites`).set(lead.auth).send({ userId: other.id }).expect(201);
    expect((await api().post(`/api/v1/guilds/${guildId}/join`).set(other.auth).send({}).expect(201)).body.myRole).toBe('member');
    await api().delete(`/api/v1/guilds/${guildId}/members/${other.id}`).set(lead.auth).expect(204);
    await api().post(`/api/v1/guilds/${guildId}/invites`).set(lead.auth).send({ userId: other.id }).expect(201);
    expect((await api().post(`/api/v1/guilds/${guildId}/requests`).set(other.auth).send({}).expect(201)).body.myRole).toBe('member');
    await api().delete(`/api/v1/guilds/${guildId}/members/${other.id}`).set(lead.auth).expect(204);

    // Sent twice at once: one invite, no error.
    const twice = await Promise.all([1, 2].map(() => api().post(`/api/v1/guilds/${guildId}/invites`).set(lead.auth).send({ userId: other.id })));
    expect(twice.map((r) => r.status)).toEqual([201, 201]);
    expect(await t.prisma.guildInvite.count({ where: { inviteeId: other.id } })).toBe(1);
    await t.prisma.guildInvite.deleteMany({ where: { inviteeId: other.id } });

    // An invite from an officer the invitee blocked is hidden everywhere and cannot be used.
    await t.prisma.friendship.create({ data: { requesterId: officer.id, addresseeId: other.id, status: 'accepted' } });
    await api().post(`/api/v1/guilds/${guildId}/invites`).set(officer.auth).send({ userId: other.id }).expect(201);
    const blockedId = (await t.prisma.guildInvite.findFirstOrThrow({ where: { inviteeId: other.id } })).id;
    await t.prisma.block.create({ data: { blockerId: other.id, blockedId: officer.id } });
    expect((await detail(other)).myInvite).toBeNull();
    expect((await api().get('/api/v1/guilds/mine').set(other.auth).expect(200)).body.invites).toEqual([]);
    await api().post(`/api/v1/guilds/invites/${blockedId}/accept`).set(other.auth).expect(404);
    await api().post(`/api/v1/guilds/${guildId}/join`).set(other.auth).send({}).expect(403);

    await api().delete(`/api/v1/guilds/${guildId}/members/${friend.id}`).set(lead.auth).expect(204);
    await api().patch(`/api/v1/guilds/${guildId}`).set(lead.auth).send({ isOpen: true }).expect(200);
    for (const a of [friend, stranger, other]) await t.prisma.user.delete({ where: { id: a.id } });
  });

  it('a minor cannot join or ask to join a guild led by an adult who hides from minors', async () => {
    const teen = await createAthlete(t, 'Teen');
    await api().patch('/api/v1/me/profile').set(teen.auth).send({ birthYear: new Date().getUTCFullYear() - 15 }).expect(200);
    await api().post(`/api/v1/guilds/${guildId}/join`).set(teen.auth).send({}).expect(404);
    await t.prisma.user.delete({ where: { id: teen.id } });
  });

  it('the guild feed shows members’ sessions and guild moments, to members only', async () => {
    const activity = await log(t, officer, run(0, 8, 45));
    const feed = (await api().get(`/api/v1/guilds/${guildId}/feed`).set(member.auth).expect(200)).body;
    const post = feed.items.find((i: { kind: string; id: string }) => i.kind === 'activity' && i.id === activity.activity.id);
    expect(post).toMatchObject({ player: { userId: officer.id }, photo: null, route: null });
    expect(post.activity.stats.avgHeartRate).toBeNull();
    expect(feed.items.some((i: { kind: string; type: string }) => i.kind === 'moment' && i.type === 'joined')).toBe(true);
    await api().get(`/api/v1/guilds/${guildId}/feed`).set((await createAthlete(t, 'Nosy')).auth).expect(404);

    // Guild mates can give kudos without being friends.
    await api().put(`/api/v1/activities/${activity.activity.id}/reaction`).set(member.auth).send({ emoji: '🔥' }).expect(200);
    // Turning guild sharing off takes the sessions out of the feed, and kudos with them.
    await api().patch('/api/v1/me/profile').set(officer.auth).send({ guildFeedVisible: false }).expect(200);
    const hidden = (await api().get(`/api/v1/guilds/${guildId}/feed`).set(member.auth).expect(200)).body;
    expect(hidden.items.some((i: { kind: string; player: { userId: string } }) => i.kind === 'activity' && i.player.userId === officer.id)).toBe(false);
    await api().put(`/api/v1/activities/${activity.activity.id}/reaction`).set(member.auth).send({ emoji: '👏' }).expect(404);
    await api().patch('/api/v1/me/profile').set(officer.auth).send({ guildFeedVisible: true }).expect(200);
  });

  it('cheers: one per person per week, three to give, and an off switch', async () => {
    await api().post(`/api/v1/guilds/${guildId}/members/${member.id}/cheer`).set(member.auth).expect(400);
    const sent = (await api().post(`/api/v1/guilds/${guildId}/members/${member.id}/cheer`).set(lead.auth).expect(201)).body;
    expect(sent.cheersLeft).toBe(2);
    const notes = (await api().get('/api/v1/notifications').set(member.auth).expect(200)).body.items;
    expect(notes.find((n: { category: string }) => n.category === 'cheer')).toMatchObject({ title: expect.stringContaining('cheering you on') });
    await api().post(`/api/v1/guilds/${guildId}/members/${member.id}/cheer`).set(officer.auth).expect(409); // already cheered this week

    await api().patch('/api/v1/me/profile').set(outsider.auth).send({ guildCheers: false }).expect(200);
    await api().post(`/api/v1/guilds/${guildId}/members/${outsider.id}/cheer`).set(lead.auth).expect(403);
    const d = await detail(lead);
    expect(d.week.cheersLeft).toBe(2);
    expect(d.members.find((m: { player: { userId: string } }) => m.player.userId === member.id).canCheer).toBe(false);
  });

  it('group sessions pay attendees who logged them together, and take it back if a session goes', async () => {
    await api().post(`/api/v1/guilds/${guildId}/events`).set(member.auth).send({ title: 'Track night', startsAt: new Date().toISOString(), durationMin: 60 }).expect(403);
    const startsAt = new Date(Date.now() - 30 * 60_000).toISOString();
    const events = (await api().post(`/api/v1/guilds/${guildId}/events`).set(lead.auth).send({ title: 'Track night', typeKey: 'running', startsAt, durationMin: 60, location: 'Stadium' }).expect(201)).body;
    const event = events.upcoming[0];
    expect(event).toMatchObject({ title: 'Track night', going: 1, imGoing: true });
    await api().put(`/api/v1/guilds/events/${event.id}/rsvp`).set(member.auth).expect(200);

    const first = await log(t, lead, run(0, 6, 35, {}, 0.75));
    await log(t, member, run(0, 6, 35, {}, 0.7));
    const bonus = (userId: string) => t.prisma.xpEntry.findFirst({ where: { userId, sourceType: 'guild', sourceId: `session:${event.id}` } });
    expect((await bonus(member.id))?.amount).toBe(GUILD_REWARDS.groupSession);
    // The first to log is paid on their next refresh.
    await t.app.get(ProgressionService).recalculate(lead.id, { type: 'test' });
    expect(await bonus(lead.id)).not.toBeNull();

    // The leader deletes their session: their bonus goes now, the partner's at their next refresh.
    await api().delete(`/api/v1/activities/${first.activity.id}`).set(lead.auth).expect((r) => expect([200, 204]).toContain(r.status));
    expect(await bonus(lead.id)).toBeNull();
    await t.app.get(ProgressionService).recalculate(member.id, { type: 'test' });
    expect(await bonus(member.id)).toBeNull(); // nobody to have trained with any more
  });

  describe('duels and leagues', () => {
    let rivalId: string;
    let third: Athlete[];

    beforeAll(async () => {
      third = [await createAthlete(t, 'RivalA'), await createAthlete(t, 'RivalB'), await createAthlete(t, 'RivalC')];
      rivalId = (await api().post('/api/v1/guilds').set(third[0]!.auth).send({ name: 'Night Owls', tag: 'OWL' }).expect(201)).body.guild.id;
      for (const a of third.slice(1)) await api().post(`/api/v1/guilds/${rivalId}/join`).set(a.auth).send({}).expect(201);
    });

    it('one guild challenges another; members cannot, and small guilds cannot duel', async () => {
      const lifters = (await api().get('/api/v1/guilds?q=Quiet').set(lead.auth).expect(200)).body.guilds[0].id;
      await api().post(`/api/v1/guilds/${guildId}/duels`).set(lead.auth).send({ opponentId: lifters }).expect(409); // one member
      await api().post(`/api/v1/guilds/${guildId}/duels`).set(member.auth).send({ opponentId: rivalId }).expect(403);
      const sent = (await api().post(`/api/v1/guilds/${guildId}/duels`).set(officer.auth).send({ opponentId: rivalId, durationDays: 7 }).expect(201)).body;
      expect(sent).toMatchObject({ status: 'pending', us: { id: guildId }, them: { id: rivalId } });
      await api().post(`/api/v1/guilds/${rivalId}/duels`).set(third[0]!.auth).send({ opponentId: guildId }).expect(409); // already open
      await api().post(`/api/v1/guilds/duels/${sent.id}/accept`).set(lead.auth).expect(404); // only the challenged guild can accept

      const accepted = (await api().post(`/api/v1/guilds/duels/${sent.id}/accept`).set(third[0]!.auth).expect(201)).body;
      expect(accepted).toMatchObject({ status: 'active', notStarted: true, us: { id: rivalId } });
      expect((await detail(lead)).duel).toMatchObject({ id: sent.id, status: 'active', rival: { name: 'Night Owls' } });
    });

    it('settles a finished duel on XP per member and pays both sides', async () => {
      const duel = await t.prisma.guildDuel.findFirstOrThrow({ where: { status: 'active' } });
      // Move the duel into the past: it covered the last ten days, ending three days ago.
      await t.prisma.guildDuel.update({ where: { id: duel.id }, data: { startsOn: localDay(10), endsOn: localDay(3) } });
      // Only XP earned since joining counts: everyone joined before the duel began.
      await t.prisma.guildMember.updateMany({ data: { joinedLocalOn: localDay(20) } });
      await log(t, third[1]!, run(5, 3, 20));
      await log(t, lead, run(5, 10, 60));
      await log(t, member, run(5, 10, 60));
      const result = await t.app.get(GuildSeasonService).runOnce(new Date());
      expect(result.duels).toBe(1);
      const settled = await t.prisma.guildDuel.findUniqueOrThrow({ where: { id: duel.id } });
      expect(settled).toMatchObject({ status: 'completed', winnerId: guildId });
      expect(settled.challengerUserIds).toEqual(expect.arrayContaining([lead.id, member.id]));
      const pay = (userId: string) => t.prisma.xpEntry.findFirst({ where: { userId, sourceType: 'guild', sourceId: `duel:${duel.id}` } });
      expect((await pay(lead.id))?.amount).toBe(GUILD_REWARDS.duelWin);
      expect((await pay(third[1]!.id))?.amount).toBe(GUILD_REWARDS.duelParticipation);
      expect(await pay(third[2]!.id)).toBeNull(); // earned nothing during the duel
      const history = (await api().get(`/api/v1/guilds/${guildId}/duels`).set(lead.auth).expect(200)).body;
      expect(history.record).toEqual({ won: 1, lost: 0, drawn: 0 });
      expect(history.current).toBeNull();
    });

    it('settles the week once: streaks, league moves and promotion pay', async () => {
      // Train yesterday, then settle as of the Monday after yesterday's week. Logging inside
      // "last week" instead would break later in the week: manual logs over 7 days old earn
      // no XP, and a week with no XP stays put.
      const trainedOn = localDay(1);
      const start = weekStart(trainedOn);
      const settleAt = new Date(`${addDays(start, 7)}T15:00:00Z`);
      expect(GuildSeasonService.lastSettleableWeek(settleAt)).toBe(start);
      // Clear any earlier settlement in this run so the week below is the one that counts.
      await t.prisma.guildWeek.deleteMany({});
      for (const a of [lead, officer, member]) await log(t, a, run(daysBack(trainedOn), 5, 30));
      await log(t, third[0]!, run(daysBack(trainedOn), 2, 20));

      // A third ranked guild so the tier has enough guilds for someone to move up.
      const extra = [await createAthlete(t, 'ExtraA'), await createAthlete(t, 'ExtraB'), await createAthlete(t, 'ExtraC')];
      const extraId = (await api().post('/api/v1/guilds').set(extra[0]!.auth).send({ name: 'Weekenders', tag: 'WKND' }).expect(201)).body.guild.id;
      for (const a of extra.slice(1)) await api().post(`/api/v1/guilds/${extraId}/join`).set(a.auth).send({}).expect(201);
      // Backdate memberships so they count for last week.
      await t.prisma.guildMember.updateMany({ data: { joinedLocalOn: addDays(start, -14) } });
      await t.prisma.guild.updateMany({ data: { createdAt: new Date(`${addDays(start, -14)}T00:00:00Z`) } });

      const first = await t.app.get(GuildSeasonService).runOnce(settleAt);
      expect(first.guildWeeks).toBeGreaterThanOrEqual(3);
      const week = await t.prisma.guildWeek.findUniqueOrThrow({ where: { guildId_weekStart: { guildId, weekStart: start } } });
      expect(week).toMatchObject({ trained: 3, streakKept: true, streakWeeks: 1, position: 1, outcome: 'promoted' });
      const guild = await t.prisma.guild.findUniqueOrThrow({ where: { id: guildId } });
      expect(guild).toMatchObject({ leagueTier: 2, streakWeeks: 1, bestStreakWeeks: 1 });
      expect((await t.prisma.xpEntry.findFirst({ where: { userId: officer.id, sourceType: 'guild', sourceId: `promotion:${guildId}:${start}` } }))?.amount).toBe(GUILD_REWARDS.promotion);
      // Weekenders did nothing: in Bronze they simply stay.
      expect((await t.prisma.guildWeek.findUniqueOrThrow({ where: { guildId_weekStart: { guildId: extraId, weekStart: start } } })).outcome).toBe('stayed');
      // Running again changes nothing.
      expect((await t.app.get(GuildSeasonService).runOnce(settleAt)).guildWeeks).toBe(0);

      const moments = (await api().get(`/api/v1/guilds/${guildId}/feed`).set(member.auth).expect(200)).body.items;
      expect(moments.some((i: { type?: string; payload?: { outcome?: string } }) => i.type === 'week' && i.payload?.outcome === 'promoted')).toBe(true);
      const league = (await api().get('/api/v1/guilds/leagues?tier=2').set(lead.auth).expect(200)).body;
      expect(league).toMatchObject({ league: { name: 'Silver' } });
      expect(league.guilds[0]).toMatchObject({ id: guildId, mine: true });
    });
  });

  it('a creator club lists the guilds linked to it', async () => {
    const club = await t.prisma.organisation.create({ data: { ownerId: lead.id, name: 'Lead Club', kind: 'creator', members: { create: { userId: lead.id, role: 'organiser' } } } });
    await api().patch(`/api/v1/guilds/${guildId}`).set(lead.auth).send({ organisationId: club.id }).expect(200);
    expect((await detail(member)).guild.organisation).toEqual({ id: club.id, name: 'Lead Club' });
    const page = (await api().get(`/api/v1/organisations/${club.id}`).set(lead.auth).expect(200)).body;
    expect(page.guilds.map((g: { id: string }) => g.id)).toEqual([guildId]);
    // A club you are not in cannot be claimed.
    const other = await t.prisma.organisation.create({ data: { ownerId: outsider.id, name: 'Other Club', kind: 'creator' } });
    await api().patch(`/api/v1/guilds/${guildId}`).set(lead.auth).send({ organisationId: other.id }).expect(404);
  });

  it('only the leader can disband a guild, which removes it for everyone', async () => {
    const g = (await api().post('/api/v1/guilds').set(officer.auth).send({ name: 'Short Lived', tag: 'GONE', focus: ['general'] }).expect(201)).body.guild.id;
    await api().post(`/api/v1/guilds/${g}/join`).set(member.auth).send({}).expect(201);
    const day = new Date().toISOString().slice(0, 10);
    const ch = await t.prisma.challenge.create({ data: { scope: 'guild', guildId: g, title: 'Guild push', objective: { kind: 'active_days', target: 5 }, startsOn: day, endsOn: day, participants: { create: { userId: member.id } } } });
    await api().delete(`/api/v1/guilds/${g}`).set(member.auth).expect(403);
    await api().delete(`/api/v1/guilds/${g}`).set(outsider.auth).expect(404);
    await api().delete(`/api/v1/guilds/${g}`).set(officer.auth).expect(204);
    await api().get(`/api/v1/guilds/${g}`).set(member.auth).expect(404);
    expect(await t.prisma.guildMember.count({ where: { guildId: g } })).toBe(0);
    expect(await t.prisma.challenge.count({ where: { id: ch.id } })).toBe(0);
    expect(await t.prisma.challengeParticipant.count({ where: { challengeId: ch.id } })).toBe(0);
  });

  it('deleting an account removes its guild moments', async () => {
    const leaver = await createAthlete(t, 'Leaver');
    await api().post(`/api/v1/guilds/${guildId}/join`).set(leaver.auth).send({}).expect(201);
    expect(await t.prisma.guildLog.count({ where: { actorId: leaver.id } })).toBe(1);
    await api().delete('/api/v1/me').set(leaver.auth).send({ password: leaver.password }).expect(204);
    expect(await t.prisma.guildLog.count({ where: { actorId: leaver.id } })).toBe(0);
  });

  it('joining still works when the guild leader account no longer exists', async () => {
    const founder = await createAthlete(t, 'Founder');
    const id = (await api().post('/api/v1/guilds').set(founder.auth).send({ name: 'Orphan Club', tag: 'ORP' }).expect(201)).body.guild.id;
    // Guild.leaderId has no foreign key, so a deleted leader leaves a dangling id.
    await t.prisma.guild.update({ where: { id }, data: { leaderId: '00000000-0000-4000-8000-000000000001' } });
    const joiner = await createAthlete(t, 'Joiner');
    await api().post(`/api/v1/guilds/${id}/join`).set(joiner.auth).send({}).expect(201);
    expect(await t.prisma.guildMember.count({ where: { guildId: id, userId: joiner.id } })).toBe(1);
    expect(await t.prisma.notification.count({ where: { userId: '00000000-0000-4000-8000-000000000001' } })).toBe(0);
  });
});
