import { ago, createAthlete, createTestApp, grantPlan, type Athlete, type TestApp } from './helpers.js';

const belt = (t: TestApp, who: Athlete, key: string, stripes: number, achievedAt: string, expected = 201) =>
  t.api().post('/api/v1/milestones').set(who.auth).send({ disciplineKey: 'bjj', kind: 'belt', key, stripes, achievedAt }).expect(expected);

describe('belt journey', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(() => t.close());

  it('keeps the current belt, the timeline and the time at the belt', async () => {
    const a = await createAthlete(t, 'Grappler');
    await belt(t, a, 'white', 0, ago(1500));
    await belt(t, a, 'blue', 0, ago(900));
    const stripe = (await belt(t, a, 'blue', 2, ago(400))).body;
    expect(stripe.milestone.label).toBe('Blue belt, 2 stripes');
    expect(stripe.progress.events.some((e: { type: string; payload: { kind: string } }) => e.type === 'belt_promoted' && e.payload.kind === 'mark')).toBe(true);

    const journey = (await t.api().get('/api/v1/belts').set(a.auth).expect(200)).body;
    const bjj = journey.items.find((i: { disciplineKey: string }) => i.disciplineKey === 'bjj');
    expect(bjj.current).toMatchObject({ stepKey: 'blue', stripes: 2, label: 'Blue belt, 2 stripes', verified: false });
    expect(bjj.timeline.map((e: { stepKey: string }) => e.stepKey)).toEqual(['white', 'blue']);
    expect(bjj.outlook).toMatchObject({ next: { kind: 'belt', stepKey: 'purple' }, minimumMonths: 24 });
    expect(bjj.outlook.monthsAtBelt).toBeGreaterThanOrEqual(29);

    // The current belt is on the public card.
    const card = (await t.api().get(`/api/v1/players/${a.id}`).set(a.auth).expect(200)).body;
    expect(card.player.belts).toEqual([expect.objectContaining({ disciplineKey: 'bjj', stepKey: 'blue', stripes: 2 })]);
  });

  it('takes back a belt trophy and its XP when the belt behind it is deleted', async () => {
    const a = await createAthlete(t, 'Tester');
    const stripe = (await belt(t, a, 'white', 1, ago(10))).body;
    const unlocked = () => t.prisma.userAchievement.count({ where: { userId: a.id, key: 'first_stripe' } });
    const trophyXp = () => t.prisma.xpEntry.count({ where: { userId: a.id, sourceType: 'achievement', sourceId: 'first_stripe' } });
    expect(await unlocked()).toBe(1);
    expect(await trophyXp()).toBe(1);

    const removed = (await t.api().delete(`/api/v1/milestones/${stripe.milestone.id}`).set(a.auth).expect(200)).body;
    expect(removed.progress.events).toContainEqual(expect.objectContaining({ type: 'achievement_removed', payload: expect.objectContaining({ key: 'first_stripe', xp: 40 }) }));
    expect(await t.prisma.notification.count({ where: { userId: a.id, title: 'Achievement removed' } })).toBe(1);
    expect(await unlocked()).toBe(0);
    expect(await trophyXp()).toBe(0);
    expect(await t.prisma.xpEntry.count({ where: { userId: a.id, sourceType: 'milestone' } })).toBe(0);

    // Recording it again earns it again.
    await belt(t, a, 'white', 1, ago(5));
    expect(await unlocked()).toBe(1);
  });

  it('records black belt degrees and rejects marks a belt cannot carry', async () => {
    const a = await createAthlete(t, 'Professor');
    await belt(t, a, 'black', 0, ago(3000));
    const degree = (await belt(t, a, 'black', 2, ago(10))).body;
    expect(degree.milestone.label).toBe('Black belt, 2nd degree');
    await belt(t, a, 'black', 7, ago(5), 400);
    await belt(t, a, 'blue', 5, ago(5), 400);
    await belt(t, a, 'coral_7', 1, ago(5), 400);
  });

  it('holds a promotion faster than the IBJJF minimum for review, and scores belts in order', async () => {
    const a = await createAthlete(t, 'Fast');
    await belt(t, a, 'blue', 0, ago(200));
    const early = (await belt(t, a, 'purple', 0, ago(10))).body;
    expect(early.issues.map((i: { code: string }) => i.code)).toContain('short_time_in_grade');
    const evidence = await t.prisma.assessment.findFirstOrThrow({ where: { milestoneId: early.milestone.id } });
    expect(evidence.status).toBe('flagged');

    const b = await createAthlete(t, 'Brown');
    const c = await createAthlete(t, 'Black');
    const brown = (await belt(t, b, 'brown', 4, ago(30))).body;
    const black = (await belt(t, c, 'black', 0, ago(30))).body;
    const [sb, sc] = await Promise.all([brown, black].map((r) => t.prisma.assessment.findFirstOrThrow({ where: { milestoneId: r.milestone.id } })));
    expect(sc!.score).toBeGreaterThan(sb!.score);
  });

  it('lets a verified black belt coach promote an athlete, verified at once', async () => {
    const coach = await grantPlan(t, await createAthlete(t, 'BeltCoach'), ['coach']);
    const athlete = await createAthlete(t, 'Student');
    await belt(t, athlete, 'white', 3, ago(500));
    const send = (body: Record<string, unknown>, expected: number) => t.api().post('/api/v1/coach/belt-promotions').set(coach.auth).send({ athleteId: athlete.id, disciplineKey: 'bjj', achievedAt: ago(1), ...body }).expect(expected);

    await send({ stepKey: 'blue' }, 409); // no relationship yet
    await t.prisma.coachAttestation.create({ data: { coachId: coach.id, athleteId: athlete.id, disciplineKey: 'bjj', status: 'verified' } });
    await belt(t, coach, 'brown', 0, ago(800));
    await send({ stepKey: 'blue' }, 409); // a brown belt cannot award belts
    await belt(t, coach, 'black', 1, ago(100));
    const promoted = (await send({ stepKey: 'blue' }, 201)).body;
    expect(promoted.milestone).toMatchObject({ label: 'Blue belt', verification: 'verified' });
    await send({ stepKey: 'black', stripes: 2 }, 409); // not above their own grade

    const journey = (await t.api().get('/api/v1/belts').set(athlete.auth).expect(200)).body;
    const bjj = journey.items.find((i: { disciplineKey: string }) => i.disciplineKey === 'bjj');
    expect(bjj.current).toMatchObject({ stepKey: 'blue', verified: true });
    expect(bjj.timeline.at(-1).marks[0].coachName).toBeTruthy();
    const evidence = await t.prisma.assessment.findFirstOrThrow({ where: { milestoneId: promoted.milestone.id } });
    expect(evidence).toMatchObject({ source: 'verified_competition', status: 'verified' });
    const note = await t.prisma.notification.findFirst({ where: { userId: athlete.id, category: 'milestone' } });
    expect(note?.title).toBe('You were promoted');
    const trophies = await t.prisma.userAchievement.findMany({ where: { userId: athlete.id } });
    expect(trophies.map((x) => x.key)).toEqual(expect.arrayContaining(['first_stripe', 'belt_promotion', 'belt_verified']));
  });

  it('filters discipline leaderboards by belt and lists the academy roster by belt', async () => {
    const owner = await grantPlan(t, await createAthlete(t, 'AcademyOwner'), ['organisations']);
    const member = await createAthlete(t, 'AcademyMember');
    await belt(t, owner, 'black', 0, ago(2000));
    await belt(t, member, 'blue', 1, ago(800));
    const org = (await t.api().post('/api/v1/organisations').set(owner.auth).send({ name: 'Mat Academy', kind: 'academy' }).expect(201)).body.organisation;
    const inv = (await t.api().post(`/api/v1/organisations/${org.id}/members`).set(owner.auth).send({ userId: member.id }).expect(201)).body;
    await t.api().post(`/api/v1/organisations/invitations/${inv.id}/accept`).set(member.auth).expect(201);

    const roster = (await t.api().get(`/api/v1/organisations/${org.id}/belts?discipline=bjj`).set(owner.auth).expect(200)).body;
    expect(roster.members.map((m: { belt: { stepKey: string } | null }) => m.belt?.stepKey)).toEqual(['black', 'blue']);
    const blue = roster.members[1];
    expect(blue).toMatchObject({ next: { stepKey: 'purple' }, minimumMonths: 24, matHoursAtBelt: null, canPromote: false });
    expect(blue.dueReason).toMatch(/minimum time/);
    await t.api().get(`/api/v1/organisations/${org.id}/belts`).set(member.auth).expect(403);

    const board = (await t.api().get('/api/v1/leaderboards?metric=legacy_mastery&discipline=bjj&belt=blue').set(owner.auth).expect(200)).body;
    expect(board.belt).toBe('blue');
    expect(board.belts.map((b: { key: string }) => b.key)).toContain('coral_7');
    await t.api().get('/api/v1/leaderboards?metric=legacy_mastery&discipline=bjj&belt=nope').set(owner.auth).expect(400);
  });

  it('re-levels black belt stripes recorded before engine 1.4 as degrees', async () => {
    const a = await createAthlete(t, 'Legacy');
    const res = (await belt(t, a, 'black', 3, ago(20))).body;
    // Simulate a pre-1.4 entry: level 4.6 (0.2 a stripe), the old label and an old engine version.
    await t.prisma.assessment.updateMany({ where: { milestoneId: res.milestone.id }, data: { rawValue: 4.6, score: 80 } });
    await t.prisma.milestone.update({ where: { id: res.milestone.id }, data: { label: 'Black belt, 3 stripes' } });
    await t.prisma.character.update({ where: { userId: a.id }, data: { engineVersion: '1.3.0' } });
    await t.api().get('/api/v1/belts').set(a.auth).expect(200);
    await t.api().get('/api/v1/leaderboards').set(a.auth).expect(200); // ensureFresh → engine_upgraded
    const ev = await t.prisma.assessment.findFirstOrThrow({ where: { milestoneId: res.milestone.id } });
    expect(ev.rawValue).toBe(4.3);
    expect((await t.prisma.milestone.findUniqueOrThrow({ where: { id: res.milestone.id } })).label).toBe('Black belt, 3rd degree');
  });
});
