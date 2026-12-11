import { ago, createAthlete, createTestApp, lift, localDay, log, overview, resetData, run, type Athlete, type TestApp } from './helpers.js';

const attr = (o: { attributes: { key: string; current: number | null; peak: number | null; confidenceLevel: string }[] }, key: string) => o.attributes.find((a) => a.key === key);

describe('progression pipeline', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
  });
  afterAll(() => t.close());

  describe('a new character', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Newcomer');
    });

    it('starts human, Dormant, level 1, at the documented baseline power', async () => {
      const o = await overview(t, a);
      expect(o.character).toMatchObject({ raceKey: 'human', rankKey: 'dormant', level: 1, totalXp: 0, overallPower: 1225, powerConfidence: 'none' });
      expect(o.power.physical).toBe(100);
      expect(o.attributes.filter((x: { layer: string }) => x.layer === 'core')).toHaveLength(8);
      expect(o.evolutions.map((e: { raceKey: string }) => e.raceKey)).toEqual(['wakened']);
    });

    it('ignores any progression value a client tries to submit', async () => {
      await t.api().patch('/api/v1/character').set(a.auth).send({ level: 50, totalXp: 999_999, overallPower: 9999, rankKey: 'apex_ascendant', raceKey: 'solari' }).expect(200);
      await t.api().patch('/api/v1/me/profile').set(a.auth).send({ role: 'ADMIN', bodyweightKg: 80 }).expect(200);
      const o = await overview(t, a);
      expect(o.character).toMatchObject({ level: 1, totalXp: 0, overallPower: 1225, rankKey: 'dormant', raceKey: 'human' });
      expect((await t.prisma.user.findUniqueOrThrow({ where: { id: a.id } })).role).toBe('USER');
    });

    it('cannot evolve or take a class that has not been earned', async () => {
      await t.api().post('/api/v1/character/evolve').set(a.auth).send({ raceKey: 'wakened' }).expect(409);
      await t.api().post('/api/v1/character/evolve').set(a.auth).send({ raceKey: 'solari' }).expect(409);
      await t.api().post('/api/v1/character/class').set(a.auth).send({ classKey: 'vanguard' }).expect(409);
      await t.api().patch('/api/v1/character').set(a.auth).send({ title: 'Apex Ascendant' }).expect(400);
    });

    it('saves every appearance choice the editor offers, including presentation', async () => {
      const res = await t.api().patch('/api/v1/character').set(a.auth).send({ appearance: { presentation: 'feminine', hairStyle: 'long' } }).expect(200);
      expect(res.body.appearance).toMatchObject({ presentation: 'feminine', hairStyle: 'long' });
      await t.api().patch('/api/v1/character').set(a.auth).send({ appearance: { presentation: 'robot' } }).expect(400);
    });

    it('requires a character before activities can be logged', async () => {
      const { registerAthlete } = await import('./helpers.js');
      const fresh = await registerAthlete(t, 'Nochar');
      await t.api().post('/api/v1/activities').set(fresh.auth).send(run(1, 5, 25)).expect(409);
      await t.api().post('/api/v1/character').set(fresh.auth).send({ name: 'Too Soon' }).expect(409); // not onboarded
    });
  });

  describe('the main sport of an athlete who skipped choosing one', () => {
    const primaryOf = async (a: Athlete) => (await t.prisma.userDiscipline.findFirst({ where: { userId: a.id, isPrimary: true } }))?.disciplineKey;

    it('follows what they train most, not the first thing logged', async () => {
      const a = await createAthlete(t, 'Skipper');
      await log(t, a, lift(6, 'back_squat', 100, 5));
      expect(await primaryOf(a)).toBe('strength');
      await log(t, a, run(4, 5, 25));
      await log(t, a, run(2, 6, 30));
      expect(await primaryOf(a)).toBe('running');
    });

    it('stays where they put it once they choose', async () => {
      const a = await createAthlete(t, 'Chooser');
      await log(t, a, lift(6, 'back_squat', 100, 5));
      await t.api().put('/api/v1/me/disciplines').set(a.auth).send({ disciplines: [{ key: 'strength', isPrimary: true }] }).expect((r) => expect(r.status).toBeLessThan(300));
      await log(t, a, run(4, 5, 25));
      await log(t, a, run(2, 6, 30));
      expect(await primaryOf(a)).toBe('strength');
    });
  });

  describe('removing a discipline', () => {
    const keys = async (a: Athlete) => (await t.prisma.userDiscipline.findMany({ where: { userId: a.id } })).map((d) => d.disciplineKey).sort();
    const save = (a: Athlete, body: object) => t.api().put('/api/v1/me/disciplines').set(a.auth).send(body).expect(200);

    it('drops a practised one only when named, and it returns with the next session', async () => {
      const a = await createAthlete(t, 'Remover');
      await log(t, a, run(4, 5, 25));
      await log(t, a, lift(3, 'back_squat', 100, 5));
      const strength = { disciplines: [{ key: 'strength', isPrimary: true }] };

      await save(a, strength); // an older app, which sends no `remove`
      expect(await keys(a)).toEqual(['running', 'strength']);

      await save(a, { ...strength, remove: ['running'] });
      expect(await keys(a)).toEqual(['strength']);

      await log(t, a, lift(2, 'back_squat', 100, 5)); // a recalculation with the old run still logged
      expect(await keys(a)).toEqual(['strength']);

      await log(t, a, run(1, 5, 26));
      expect(await keys(a)).toEqual(['running', 'strength']);
    });
  });

  describe('logging, editing and deleting an activity', () => {
    let a: Athlete;
    let activityId: string;
    beforeAll(async () => {
      a = await createAthlete(t, 'Runner');
    });

    it('records a run: XP, derived evidence and attributes all follow', async () => {
      const res = await log(t, a, run(0, 5, 25));
      activityId = res.activity.id;
      expect(res.validation.status).toBe('accepted');
      expect(res.activity).toMatchObject({ typeKey: 'running', category: 'fitness', disciplineKey: 'running', source: 'manual', localDate: localDay(0) });
      expect(res.progress.xp.gained).toBe(38); // 25 min × 1.5, rounded

      const detail = (await t.api().get(`/api/v1/activities/${activityId}`).set(a.auth).expect(200)).body;
      expect(detail.xp).toBe(38);
      expect(detail.assessments.map((x: { typeKey: string }) => x.typeKey).sort()).toEqual(['longest_run', 'run_5k']);
      expect(detail.assessments[0].source).toBe('manual_activity');

      const o = await overview(t, a);
      expect(attr(o, 'endurance')!.current).toBe(48.7); // 25:00 sits between the 26:00 → 45 and 23:00 → 56 anchors
      expect(attr(o, 'endurance')!.confidenceLevel).toBe('provisional');
      expect(attr(o, 'running.aerobic_performance')!.current).not.toBeNull();
      expect(attr(o, 'strength')!.current).toBeNull();
      expect(o.character.totalXp).toBe(38);
      expect(o.character.overallPower).toBeGreaterThan(1225);
      expect(o.disciplineMastery[0]).toMatchObject({ disciplineKey: 'running' });
    });

    it('rejects impossible data without storing anything', async () => {
      const before = await t.prisma.activity.count({ where: { userId: a.id } });
      const res = await log(t, a, run(1, 10, 20), 422);
      expect(res.code).toBe('activity_rejected');
      expect(res.issues.map((i: { code: string }) => i.code)).toContain('speed_impossible');
      expect(await t.prisma.activity.count({ where: { userId: a.id } })).toBe(before);
      await log(t, a, { ...run(0, 5, 25), startedAt: new Date(Date.now() + 3 * 3_600_000).toISOString() }, 422);
      await log(t, a, { typeKey: 'quidditch', startedAt: ago(1), durationSec: 600, metrics: {} }, 422);
      await log(t, a, { typeKey: 'running', startedAt: 'yesterday', durationSec: 600 }, 400);
    });

    it('detects a duplicate of an existing activity', async () => {
      const res = await log(t, a, run(0, 5, 25), 409);
      expect(res).toMatchObject({ code: 'duplicate_activity', duplicateOfId: activityId });
    });

    it('stores an elite-level entry as flagged: visible, but unpaid and held out of the peak', async () => {
      const res = await log(t, a, run(2, 10, 28)); // 21.4 km/h
      expect(res.validation.status).toBe('flagged');
      expect(res.progress.xp.gained).toBe(0);
      const o = await overview(t, a);
      expect(attr(o, 'endurance')!.current).toBe(48.7); // the validated result still represents the athlete
      await t.api().delete(`/api/v1/activities/${res.activity.id}`).set(a.auth).expect(200);
    });

    it('recomputes XP and evidence when the activity is edited', async () => {
      const res = (await t.api().patch(`/api/v1/activities/${activityId}`).set(a.auth).send({ durationSec: 50 * 60, metrics: { distanceKm: 5 } }).expect(200)).body;
      expect(res.progress.xp.gained).toBe(37); // 75 − 38
      const o = await overview(t, a);
      expect(o.character.totalXp).toBe(75);
      expect(attr(o, 'endurance')!.current).toBeLessThan(48.7); // a slower 5 km
      await t.api().patch(`/api/v1/activities/${activityId}`).set(a.auth).send({ durationSec: 10 * 60, metrics: { distanceKm: 5 } }).expect(422);
      expect((await overview(t, a)).character.totalXp).toBe(75); // a rejected edit changes nothing
    });

    it('a note-only edit keeps the measurements and the XP', async () => {
      const res = (await t.api().patch(`/api/v1/activities/${activityId}`).set(a.auth).send({ notes: 'Felt easy.' }).expect(200)).body;
      expect(res.activity).toMatchObject({ notes: 'Felt easy.', durationSec: 3000 });
      expect(res.activity.metrics.distanceKm).toBe(5);
      expect(res.progress.xp.gained).toBe(0);
    });

    it('deleting the activity reverts everything it produced, and the history explains it', async () => {
      const res = (await t.api().delete(`/api/v1/activities/${activityId}`).set(a.auth).expect(200)).body;
      expect(res.progress.xp).toMatchObject({ before: 75, after: 0, gained: -75 });

      const o = await overview(t, a);
      expect(o.character).toMatchObject({ totalXp: 0, level: 1, overallPower: 1225 });
      expect(attr(o, 'endurance')!.current).toBeNull();
      expect(attr(o, 'endurance')!.peak).toBeNull();

      await t.api().get(`/api/v1/activities/${activityId}`).set(a.auth).expect(404);
      expect(await t.prisma.assessment.count({ where: { activityId } })).toBe(0);
      expect(await t.prisma.xpEntry.count({ where: { userId: a.id } })).toBe(0);
      // Soft-deleted: the row remains so past calculations stay explainable.
      expect((await t.prisma.activity.findUniqueOrThrow({ where: { id: activityId } })).deletedAt).not.toBeNull();

      const history = (await t.api().get('/api/v1/progression/history').set(a.auth).expect(200)).body.runs;
      expect(history.map((r: { trigger: string }) => r.trigger)).toEqual(expect.arrayContaining(['character_created', 'activity_created', 'activity_updated', 'activity_deleted']));
      const deletion = history.find((r: { trigger: string; triggerRef: string }) => r.trigger === 'activity_deleted' && r.triggerRef === activityId);
      expect(deletion.changes).toEqual(expect.arrayContaining([expect.objectContaining({ kind: 'xp', from: 75, to: 0 }), expect.objectContaining({ kind: 'attribute', key: 'endurance' })]));
      expect(deletion.engineVersion).toMatch(/^\d+\.\d+\.\d+$/);

      const events = (await t.api().get('/api/v1/progression/events').set(a.auth).expect(200)).body.events;
      expect(events.map((e: { type: string }) => e.type)).toContain('activity_removed');
    });
  });

  describe('XP rules through the API', () => {
    it('pays the second session half and the third nothing, and caps the day', async () => {
      const a = await createAthlete(t, 'Sessions');
      const first = await log(t, a, { typeKey: 'hiit', startedAt: ago(1, 9), durationSec: 40 * 60, metrics: {} });
      const second = await log(t, a, { typeKey: 'cycling', startedAt: ago(1, 6), durationSec: 40 * 60, metrics: { distanceKm: 15 } });
      const third = await log(t, a, { typeKey: 'swimming', startedAt: ago(1, 3), durationSec: 40 * 60, metrics: { distanceKm: 1.2 } });
      const paid = async (id: string) => (await t.api().get(`/api/v1/activities/${id}`).set(a.auth).expect(200)).body.xp;
      expect(await paid(first.activity.id)).toBe(72); // 40 min × 1.8
      expect(await paid(second.activity.id)).toBe(26); // 40 min × 1.3 × 0.5
      expect(await paid(third.activity.id)).toBe(0);
      const xp = (await t.api().get('/api/v1/progression/xp').set(a.auth).expect(200)).body;
      expect(xp.days.find((d: { date: string }) => d.date === localDay(1)).total).toBe(98);
    });

    it('pays nothing for entries logged more than a week late', async () => {
      const a = await createAthlete(t, 'Late');
      const res = await log(t, a, run(10, 5, 30));
      expect(res.validation.status).toBe('accepted');
      expect(res.progress.xp.gained).toBe(0);
    });

    it('rewards a healthy night more than a short one', async () => {
      const a = await createAthlete(t, 'Sleeper');
      const good = await log(t, a, { typeKey: 'sleep', startedAt: ago(1, 14), durationSec: 8 * 3600, metrics: { sleepQuality: 4 } });
      const short = await log(t, a, { typeKey: 'sleep', startedAt: ago(2, 14), durationSec: 5 * 3600, metrics: {} });
      expect(good.progress.xp.gained).toBe(20);
      expect(short.progress.xp.gained).toBe(8);
    });

    it('XP alone never earns a rank', async () => {
      const a = await createAthlete(t, 'Grinder');
      // Simulate an absurd XP balance directly in the ledger, then recalculate.
      await t.prisma.xpEntry.create({ data: { userId: a.id, amount: 2_000_000, sourceType: 'achievement', sourceId: 'test-grant', localDate: localDay(0), reason: 'test', rulesVersion: 'test' } });
      await t.api().patch('/api/v1/me/profile').set(a.auth).send({ heightCm: 181 }).expect(200);
      const o = await overview(t, a);
      expect(o.level.level).toBeGreaterThan(40);
      expect(o.character.rankKey).toBe('dormant');
    });
  });

  describe('personal records', () => {
    it('recognises a record, pays for it, and takes it back if the lift is deleted', async () => {
      const a = await createAthlete(t, 'Lifter');
      const base = await log(t, a, lift(2, 'back_squat', 100, 5));
      expect(base.progress.events.some((e: { type: string }) => e.type === 'personal_record')).toBe(false); // a first entry is a baseline

      const better = await log(t, a, lift(1, 'back_squat', 110, 5));
      expect(better.progress.events.find((e: { type: string }) => e.type === 'personal_record').payload).toMatchObject({ key: 'e1rm:back_squat', value: 128.3 });
      const paid = (await t.api().get(`/api/v1/activities/${better.activity.id}`).set(a.auth).expect(200)).body.xp;
      expect(paid).toBe(72 + 30); // the session + the record
      expect(better.progress.events.some((e: { type: string; payload: { key: string } }) => e.type === 'achievement_unlocked' && e.payload.key === 'first_record')).toBe(true);

      const records = (await t.api().get('/api/v1/progression/records').set(a.auth).expect(200)).body;
      expect(records.bests.find((b: { key: string }) => b.key === 'e1rm:back_squat').value).toBe(128.3);

      const o = await overview(t, a);
      expect(attr(o, 'strength')!.current).not.toBeNull();
      expect(attr(o, 'endurance')!.current).toBeNull(); // lifting grants no endurance

      const removed = (await t.api().delete(`/api/v1/activities/${better.activity.id}`).set(a.auth).expect(200)).body;
      // The session, the record, and the A Line Crossed trophy (50 XP) the record earned.
      expect(removed.progress.xp.gained).toBe(-(72 + 30 + 50));
      expect(await t.prisma.userAchievement.count({ where: { userId: a.id, key: 'first_record' } })).toBe(0);
      const after = (await t.api().get('/api/v1/progression/records').set(a.auth).expect(200)).body;
      expect(after.bests.find((b: { key: string }) => b.key === 'e1rm:back_squat').value).toBe(116.7);
      expect(after.recent).toHaveLength(0);
    });

    it('scores lifts logged before a bodyweight was on file once one is added', async () => {
      const a = await createAthlete(t, 'Noweight', { bodyweightKg: null });
      await log(t, a, lift(1, 'deadlift', 140, 3));
      expect(attr(await overview(t, a), 'strength')!.current).toBeNull();
      await t.api().patch('/api/v1/me/profile').set(a.auth).send({ bodyweightKg: 70 }).expect(200);
      expect(attr(await overview(t, a), 'strength')!.current).not.toBeNull();
    });
  });

  describe('assessments and milestones', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Tested', { disciplines: [{ key: 'bjj', isPrimary: true, declaredYears: 6 }] });
    });

    it('scores a standardized test on the server and pays XP once per cooldown', async () => {
      const res = (await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'run_5k', rawValue: 1380, score: 100, status: 'verified' }).expect(201)).body;
      expect(res.score).toBe(56); // the client-supplied score and status were ignored
      expect(res.assessment).toMatchObject({ source: 'standardized_test', status: 'accepted' });
      expect(res.xpAwarded).toBe(40);

      const again = (await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'run_5k', rawValue: 1370 }).expect(201)).body;
      expect(again.xpAwarded).toBe(0);

      const o = await overview(t, a);
      expect(attr(o, 'endurance')!.current).toBeCloseTo(56.7, 0);
      expect(attr(o, 'endurance')!.confidenceLevel).toBe('developing');
    });

    it('explains an attribute: indicators, the evidence used, and history', async () => {
      const detail = (await t.api().get('/api/v1/progression/attributes/endurance').set(a.auth).expect(200)).body;
      expect(detail.attribute.indicators.find((i: { key: string }) => i.key === 'core.endurance.aerobic').current).not.toBeNull();
      expect(detail.evidence.filter((e: { usedForCurrent: boolean }) => e.usedForCurrent)).toHaveLength(1);
      expect(detail.history.length).toBeGreaterThanOrEqual(1);
      expect(detail.assessmentTypes.some((x: { key: string }) => x.key === 'cooper_12min')).toBe(true);
      await t.api().get('/api/v1/progression/attributes/charisma').set(a.auth).expect(404);
    });

    it('rejects implausible results and unknown tests', async () => {
      const bad = (await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'run_5k', rawValue: 200 }).expect(422)).body;
      expect(bad.issues[0].code).toBe('out_of_bounds');
      await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'telekinesis', rawValue: 5 }).expect(404);
      await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'run_5k', rawValue: 1380, measuredAt: new Date(Date.now() + 86_400_000).toISOString() }).expect(422);
    });

    it('caps self-reported skill ratings', async () => {
      const res = (await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'bjj_grappling', rawValue: 10, source: 'standardized_test' }).expect(201)).body;
      expect(res.assessment.source).toBe('self_reported'); // a rating is never a standardized test
      expect(res.score).toBe(65);
      expect(res.capped).toBe(true);
    });

    it('records a belt as a milestone that informs Technical Mastery only', async () => {
      const res = (await t.api().post('/api/v1/milestones').set(a.auth).send({ disciplineKey: 'bjj', kind: 'belt', key: 'purple', stripes: 2, federation: 'IBJJF', achievedAt: ago(200) }).expect(201)).body;
      expect(res.milestone).toMatchObject({ label: 'Purple belt, 2 stripes', verification: 'self_reported' });
      const o = await overview(t, a);
      expect(attr(o, 'bjj.technical_mastery')!.current).toBeCloseTo(54.9, 0); // self-reported belts are scaled under the cap (engine 1.4)
      expect(attr(o, 'strength')!.current).toBeNull();
      expect(o.power.specializations[0]).toMatchObject({ disciplineKey: 'bjj' });
      await t.api().post('/api/v1/milestones').set(a.auth).send({ disciplineKey: 'running', kind: 'belt', key: 'purple', achievedAt: ago(1) }).expect(400);
    });

    it('needs a bodyweight to score a lift', async () => {
      const b = await createAthlete(t, 'Unweighed', { bodyweightKg: null });
      const res = (await t.api().post('/api/v1/assessments').set(b.auth).send({ typeKey: 'e1rm_squat', rawValue: 140, source: 'self_reported' }).expect(422)).body;
      expect(res.issues[0].code).toBe('bodyweight_required');
    });

    it('keeps the value but asks for a retest when the evidence is old', async () => {
      const b = await createAthlete(t, 'Stale');
      await t.api().post('/api/v1/assessments').set(b.auth).send({ typeKey: 'vertical_jump', rawValue: 60, measuredAt: ago(200) }).expect(201);
      const o = await overview(t, b);
      expect(attr(o, 'explosiveness')!.current).toBe(76);
      expect(o.attributes.find((x: { key: string }) => x.key === 'explosiveness').needsReassessment).toBe(true);
      expect(o.reassessments.find((r: { attributeKey: string }) => r.attributeKey === 'explosiveness').reason).toBe('stale_evidence');

      const requested = (await t.api().post('/api/v1/progression/reassessments').set(b.auth).send({ attributeKey: 'agility' }).expect(201)).body;
      expect(requested.reassessments[0]).toMatchObject({ attributeKey: 'agility', reason: 'user_requested' });
    });

    it('current capability falls with new evidence while the peak stays', async () => {
      const b = await createAthlete(t, 'Shifting');
      await t.api().post('/api/v1/assessments').set(b.auth).send({ typeKey: 'vertical_jump', rawValue: 70, measuredAt: ago(300) }).expect(201);
      await t.api().post('/api/v1/assessments').set(b.auth).send({ typeKey: 'vertical_jump', rawValue: 45 }).expect(201);
      const e = attr(await overview(t, b), 'explosiveness')!;
      expect(e.current).toBe(53.5);
      expect(e.peak).toBe(88);
    });

    it('deleting a result removes its effect and its XP', async () => {
      const b = await createAthlete(t, 'Undo');
      const res = (await t.api().post('/api/v1/assessments').set(b.auth).send({ typeKey: 't_test', rawValue: 10.5 }).expect(201)).body;
      expect(attr(await overview(t, b), 'agility')!.current).toBe(62);
      await t.api().delete(`/api/v1/assessments/${res.assessment.id}`).set(b.auth).expect(200);
      const o = await overview(t, b);
      expect(attr(o, 'agility')!.current).toBeNull();
      expect(o.character.totalXp).toBe(0);
    });
  });

  describe('quests', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Quester', { disciplines: [{ key: 'running', isPrimary: true }] });
    });

    it('assigns daily, weekly, monthly and milestone quests', async () => {
      const q = (await t.api().get('/api/v1/quests').set(a.auth).expect(200)).body;
      expect(q.daily).toHaveLength(3);
      expect(q.weekly.length).toBeGreaterThanOrEqual(3);
      expect(q.weekly.some((x: { key: string }) => x.key === 'weekly_run_10k')).toBe(true); // a quest for the enrolled discipline
      expect(q.weekly.some((x: { key: string }) => x.key === 'weekly_mat_time')).toBe(false);
      expect(q.monthly.map((x: { key: string }) => x.key)).toContain('monthly_constancy');
      expect(q.milestones.map((x: { key: string }) => x.key)).toContain('milestone_first_step');
      expect(q.collective.map((x: { key: string }) => x.key)).toContain('community_thousand_fires');
      // Assignment is stable for the day.
      const again = (await t.api().get('/api/v1/quests').set(a.auth).expect(200)).body;
      expect(again.daily.map((x: { key: string }) => x.key)).toEqual(q.daily.map((x: { key: string }) => x.key));
    });

    it('completes a quest from real activity, pays on claim, and revokes the reward if the activity is deleted', async () => {
      const logged = await log(t, a, run(0, 6, 36));
      expect(logged.progress.events.some((e: { type: string; payload: { questKey: string } }) => e.type === 'quest_completed' && e.payload.questKey === 'milestone_first_step')).toBe(true);
      // The trophy comes with the activity itself, whether or not the quest is ever claimed.
      expect(logged.progress.events.some((e: { type: string; payload: { key: string } }) => e.type === 'achievement_unlocked' && e.payload.key === 'first_step')).toBe(true);
      // The unlock carries its category, so a card can draw the right medal without fetching it.
      expect(logged.progress.events.find((e: { type: string; payload: { key: string } }) => e.type === 'achievement_unlocked' && e.payload.key === 'first_step')?.payload.category).toEqual(expect.any(String));

      let q = (await t.api().get('/api/v1/quests').set(a.auth).expect(200)).body;
      const first = q.milestones.find((x: { key: string }) => x.key === 'milestone_first_step');
      expect(first).toMatchObject({ status: 'completed', progress: 1, target: 1 });
      expect(q.weekly.find((x: { key: string }) => x.key === 'weekly_run_10k')).toMatchObject({ status: 'active', progress: 6, target: 10 });

      const before = (await overview(t, a)).character.totalXp;
      const claim = (await t.api().post(`/api/v1/quests/${first.id}/claim`).set(a.auth).expect(201)).body;
      expect(claim.claimed.xp).toBe(60);
      expect(claim.progress.events.some((e: { type: string; payload: { key: string } }) => e.type === 'achievement_unlocked' && e.payload.key === 'first_step')).toBe(false); // already earned
      expect((await overview(t, a)).character.totalXp).toBe(before + 60);
      // A quest pays once.
      await t.api().post(`/api/v1/quests/${first.id}/claim`).set(a.auth).expect(409);

      const removed = (await t.api().delete(`/api/v1/activities/${logged.activity.id}`).set(a.auth).expect(200)).body;
      expect(removed.progress.events.some((e: { type: string }) => e.type === 'quest_reward_revoked')).toBe(true);
      q = (await t.api().get('/api/v1/quests').set(a.auth).expect(200)).body;
      expect(q.milestones.find((x: { key: string }) => x.key === 'milestone_first_step')).toMatchObject({ status: 'active', progress: 0 });
      expect(q.weekly.find((x: { key: string }) => x.key === 'weekly_run_10k').progress).toBe(0);
      expect((await overview(t, a)).character.totalXp).toBe(0);
    });

    it('shows which friends finished the same quest, most recent first, respecting privacy and mutes', async () => {
      const befriend = async (x: Athlete, y: Athlete) => {
        await t.api().post('/api/v1/friends/requests').set(x.auth).send({ userId: y.id }).expect(201);
        const incoming = (await t.api().get('/api/v1/friends').set(y.auth).expect(200)).body.incoming;
        await t.api().post(`/api/v1/friends/requests/${incoming[0].id}/accept`).set(y.auth).expect(200);
      };
      const me = await createAthlete(t, 'Watcher', { disciplines: [{ key: 'running', isPrimary: true }] });
      const [ana, rui, marta, hidden, stranger] = (await Promise.all(['Ana', 'Rui', 'Marta', 'Private', 'Stranger'].map((n) => createAthlete(t, n, { disciplines: [{ key: 'running', isPrimary: true }] })))) as [Athlete, Athlete, Athlete, Athlete, Athlete];
      for (const f of [ana, rui, marta, hidden]) await befriend(me, f);
      await t.api().patch('/api/v1/me/profile').set(hidden.auth).send({ publicRecognition: false }).expect(200);
      // Finish order: Ana, then Rui, then Marta, then the two who must never show.
      for (const f of [ana, rui, marta, hidden, stranger]) await log(t, f, run(0, 6, 36));

      const done = async () => (await t.api().get('/api/v1/quests').set(me.auth).expect(200)).body.milestones.find((x: { key: string }) => x.key === 'milestone_first_step').friendsDone;
      let fd = await done();
      expect(fd.total).toBe(3);
      expect(fd.players.map((p: { userId: string }) => p.userId)).toEqual([marta.id, rui.id, ana.id]);
      expect(fd.players[0]).not.toHaveProperty('email');

      await t.api().post('/api/v1/safety/mute').set(me.auth).send({ userId: marta.id }).expect(204);
      fd = await done();
      expect(fd.total).toBe(2);
      expect(fd.players.map((p: { userId: string }) => p.userId)).toEqual([rui.id, ana.id]);

      // A quest nobody finished carries an empty list, not a missing field.
      const q = (await t.api().get('/api/v1/quests').set(me.auth).expect(200)).body;
      expect(q.monthly.find((x: { key: string }) => x.key === 'monthly_constancy').friendsDone).toEqual({ total: 0, players: [] });
    });

    it('raises a level-up event when XP crosses a level', async () => {
      const b = await createAthlete(t, 'Leveller');
      const first = await log(t, b, { typeKey: 'hiit', startedAt: ago(1, 5), durationSec: 60 * 60, metrics: {} }); // 108 XP
      expect(first.progress.level.level).toBe(2);
      expect(first.progress.events.find((e: { type: string }) => e.type === 'level_up').payload).toEqual({ from: 1, to: 2 });
      const unseen = (await t.api().get('/api/v1/progression/events?unseen=true').set(b.auth).expect(200)).body.events;
      expect(unseen.some((e: { type: string }) => e.type === 'level_up')).toBe(true);
      await t.api().post('/api/v1/progression/events/seen').set(b.auth).send({ ids: unseen.map((e: { id: string }) => e.id) }).expect(204);
      expect((await t.api().get('/api/v1/progression/events?unseen=true').set(b.auth).expect(200)).body.events).toHaveLength(0);
    });
  });

  describe('rank, class and evolution', () => {
    it('earns ranks from demonstrated capability plus level, then a class and an evolution', async () => {
      const a = await createAthlete(t, 'Climber');
      // Level: a legitimate ledger balance (the pipeline, not the client, decides what it unlocks).
      await t.prisma.xpEntry.create({ data: { userId: a.id, amount: 30_000, sourceType: 'achievement', sourceId: 'test-level', localDate: localDay(0), reason: 'test', rulesVersion: 'test' } });
      const tests: [string, number][] = [
        ['e1rm_squat', 150], ['max_pullups', 14], ['plank_hold', 200], ['vertical_jump', 62], ['broad_jump', 255], ['run_5k', 1250], ['run_1k', 215], ['t_test', 10.2], ['sit_and_reach', 14],
      ];
      for (const [typeKey, rawValue] of tests) {
        await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey, rawValue, measuredAt: ago(12) }).expect(201);
        await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey, rawValue }).expect(201); // repeat → established
      }
      const o = await overview(t, a);
      expect(['ridgewalker', 'cragsworn', 'stormcrest']).toContain(o.character.rankKey);
      expect(o.character.powerConfidence).not.toBe('none');
      expect(o.rank.next.requirements.length).toBeGreaterThan(0);

      const power = (await t.api().get('/api/v1/progression/power').set(a.auth).expect(200)).body;
      expect(power.power.breakdown.overall.map((x: { key: string }) => x.key)).toEqual(['physical', 'specialization', 'lifestyle']);
      expect(power.ladder.filter((r: { earnedAt: string | null }) => r.earnedAt).length).toBeGreaterThanOrEqual(3);
      expect(power.notice).toMatch(/not a universal measure/);

      // Class: unlocked by measured strength + explosiveness.
      expect(o.classes.find((c: { classKey: string }) => c.classKey === 'vanguard').unlocked).toBe(true);
      const withClass = (await t.api().post('/api/v1/character/class').set(a.auth).send({ classKey: 'vanguard' }).expect(201)).body;
      expect(withClass.classKey).toBe('vanguard');
      await t.api().post('/api/v1/character/class').set(a.auth).send({ classKey: 'lumenweaver' }).expect(409);

      // Evolution: human → wakened; the previous form stays in the history.
      const evolved = (await t.api().post('/api/v1/character/evolve').set(a.auth).send({ raceKey: 'wakened' }).expect(201)).body;
      expect(evolved.character.raceKey).toBe('wakened');
      expect(evolved.event).toMatchObject({ fromRaceKey: 'human', toRaceKey: 'wakened', reattunement: false });
      await t.api().post('/api/v1/character/evolve').set(a.auth).send({ raceKey: 'wakened' }).expect(409);
      const history = (await t.api().get('/api/v1/character/history').set(a.auth).expect(200)).body;
      expect(history.evolutions).toHaveLength(1);
      expect(history.ranks.length).toBeGreaterThanOrEqual(3);
      expect(history.classes).toHaveLength(1);

      // An earned title can be worn.
      await t.api().patch('/api/v1/character').set(a.auth).send({ title: 'Wayfarer' }).expect(200);

      // The codex opens with progress.
      const lore = (await t.api().get('/api/v1/lore').set(a.auth).expect(200)).body.entries;
      expect(lore.find((e: { key: string }) => e.key === 'chapter_4_first_light').locked).toBe(false);
      expect(lore.find((e: { key: string }) => e.key === 'chapter_5_the_five_doors')).toMatchObject({ locked: true, body: null });
    });
  });
});
