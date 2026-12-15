import { ago, createAthlete, createTestApp, lift, log, overview, resetData, run, type Athlete, type TestApp } from './helpers.js';

/** Track A (core loop): training preferences, wellbeing, pause mode, bodyweight history… */
describe('track A, core loop', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
  });
  afterAll(() => t.close());

  describe('training preferences (A1 units)', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Units');
    });

    it('defaults to metric', async () => {
      const res = await t.api().get('/api/v1/progression/preferences').set(a.auth).expect(200);
      expect(res.body).toMatchObject({ units: 'metric', weightUnit: null, distanceUnit: null, resolved: { weight: 'kg', distance: 'km', swim: 'm' } });
    });

    it('stores a system and per-quantity overrides, visible on /me', async () => {
      const res = await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ units: 'imperial', swimUnit: 'm' }).expect(200);
      expect(res.body.resolved).toEqual({ weight: 'lb', distance: 'mi', swim: 'm' });
      const back = await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ units: 'metric', distanceUnit: 'mi', swimUnit: null }).expect(200);
      expect(back.body.resolved).toEqual({ weight: 'kg', distance: 'mi', swim: 'm' });
      const me = await t.api().get('/api/v1/me').set(a.auth).expect(200);
      expect(me.body.profile).toMatchObject({ units: 'metric', distanceUnit: 'mi', swimUnit: null });
    });

    it('rejects unknown units and unknown fields', async () => {
      await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ weightUnit: 'stone' }).expect(400);
      await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ role: 'ADMIN' }).expect(400);
    });

    it('requires sign-in', async () => {
      await t.api().get('/api/v1/progression/preferences').expect(401);
    });
  });

  describe('wellbeing guardrails (A3)', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Wellbeing');
    });

    it('is quiet for a normal day', async () => {
      await log(t, a, run(0, 5, 30, {}, 6));
      const res = await t.api().get('/api/v1/progression/wellbeing').set(a.auth).expect(200);
      expect(res.body.signals).toEqual([]);
      expect(res.body.resource.url).toMatch(/^https:\/\//);
    });

    it('checks in after four sessions in a day, without touching XP or power', async () => {
      for (const h of [4, 2, 0.5]) await log(t, a, run(0, 5, 30, {}, h));
      const before = await overview(t, a);
      const res = await t.api().get('/api/v1/progression/wellbeing').set(a.auth).expect(200);
      expect(res.body.signals.map((s: { key: string }) => s.key)).toEqual(['many_sessions_today']);
      expect(res.body.signals[0].showResource).toBe(true);
      const after = await overview(t, a);
      expect(after.character.totalXp).toBe(before.character.totalXp);
    });

    it('can be dismissed for a few days', async () => {
      const res = await t.api().post('/api/v1/progression/wellbeing/dismiss').set(a.auth).expect(200);
      expect(res.body.signals).toEqual([]);
      expect(Date.parse(res.body.dismissedUntil)).toBeGreaterThan(Date.now() + 2 * 86_400_000);
    });

    it('stores the hide-bodyweight preference', async () => {
      const res = await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ hideBodyweightViews: true }).expect(200);
      expect(res.body.hideBodyweightViews).toBe(true);
      const w = await t.api().get('/api/v1/progression/wellbeing').set(a.auth).expect(200);
      expect(w.body.hideBodyweightViews).toBe(true);
    });
  });

  describe('XP reasons and the daily meter (A5)', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Ledger');
    });

    it('explains every result, including the unpaid third session', async () => {
      const first = await log(t, a, run(0, 5, 30, {}, 6));
      expect(first.xpExplanation.amount).toBeGreaterThan(0);
      expect(first.xpExplanation.reason).toMatch(/Running: 30 min/);
      expect(first.xpDay).toMatchObject({ trainingSessions: 1, nextSessionMultiplier: 0.5, activity: { cap: 300 } });
      await log(t, a, run(0, 5, 30, {}, 4));
      const third = await log(t, a, run(0, 5, 30, {}, 2));
      expect(third.xpExplanation).toEqual({ amount: 0, reason: expect.stringMatching(/beyond two sessions/) });
      expect(third.xpDay.nextSessionMultiplier).toBe(0);
    });

    it('explains a second meal log', async () => {
      const meal = { typeKey: 'nutrition', durationSec: 0, metrics: { meals: [{ name: 'Lunch', items: [{ name: 'Rice' }] }] } };
      await log(t, a, { ...meal, startedAt: new Date(Date.now() - 3 * 3600_000).toISOString() });
      const second = await log(t, a, { ...meal, startedAt: new Date(Date.now() - 3600_000).toISOString() });
      expect(second.xpExplanation.reason).toMatch(/first meal/);
    });

    it('puts the meter on the dashboard overview', async () => {
      const o = await overview(t, a);
      expect(o.xpDay.activity.earned).toBeGreaterThan(0);
      expect(o.xpDay.trainingSessions).toBe(3);
      expect(o.xpDay.lifestyle.earned).toBe(10);
    });
  });

  describe('batch logging, brick sessions and flags (A6)', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Batcher');
    });

    it('logs the week in one request', async () => {
      const items = [1, 2, 3, 4].map((d) => run(d, 5, 30));
      const res = await t.api().post('/api/v1/activities/batch').set(a.auth).send({ items }).expect(201);
      expect(res.body.activities).toHaveLength(4);
      expect(res.body.sessionGroupId).toBeNull();
      expect(res.body.progress.xp.gained).toBeGreaterThan(0);
    });

    it('rejects the whole batch and names the bad entry', async () => {
      const res = await t.api().post('/api/v1/activities/batch').set(a.auth).send({ items: [run(5, 5, 30), run(6, 500, 30)] }).expect(422);
      expect(res.body.itemIndex).toBe(1);
      const list = await t.api().get('/api/v1/activities').query({ from: ago(6).slice(0, 10) }).set(a.auth).expect(200);
      expect(list.body.items.filter((x: { localDate: string }) => x.localDate <= ago(5).slice(0, 10))).toHaveLength(0);
    });

    it('pays a swim-bike-run brick as one session', async () => {
      const start = Date.now() - 5 * 3600_000;
      const leg = (typeKey: string, offsetMin: number, minutes: number, distanceKm: number) => ({ typeKey, startedAt: new Date(start + offsetMin * 60_000).toISOString(), durationSec: minutes * 60, metrics: { distanceKm } });
      const res = await t.api().post('/api/v1/activities/batch').set(a.auth).send({ brick: true, items: [leg('swimming', 0, 30, 1.5), leg('cycling', 35, 60, 30), leg('running', 100, 30, 6)] }).expect(201);
      expect(res.body.sessionGroupId).toMatch(/^[0-9a-f-]{36}$/);
      expect(res.body.xpDay.trainingSessions).toBe(3);
      const ledger = await t.prisma.xpEntry.findMany({ where: { userId: a.id, sourceId: { in: res.body.activities.map((x: { id: string }) => x.id) } } });
      expect(ledger).toHaveLength(3);
      expect(ledger.every((e) => e.amount > 0)).toBe(true);
    });

    it('refuses a brick with a non-training leg', async () => {
      const meal = { typeKey: 'nutrition', startedAt: ago(0, 1), durationSec: 0, metrics: { meals: [{ name: 'Lunch' }] } };
      await t.api().post('/api/v1/activities/batch').set(a.auth).send({ brick: true, items: [run(0, 5, 30, {}, 3), meal] }).expect(422);
    });

    it('accepts walking as a brick leg (any real sport, not just isTraining)', async () => {
      const walk = { typeKey: 'walking', startedAt: ago(0, 1), durationSec: 1800, metrics: { distanceKm: 2 } };
      const res = await t.api().post('/api/v1/activities/batch').set(a.auth).send({ brick: true, items: [run(0, 5, 30, {}, 3), walk] }).expect(201);
      expect(res.body.activities.map((x: { typeKey: string }) => x.typeKey)).toEqual(['running', 'walking']);
    });

    it('rejects a brick whose legs are on different days', async () => {
      // One leg "now", one "yesterday": two distinct days. The old check only rejected 3+ distinct days, silently accepting this.
      const legs = [run(0, 5, 30, {}, 1), run(1, 5, 30, {}, 1)];
      const res = await t.api().post('/api/v1/activities/batch').set(a.auth).send({ brick: true, items: legs }).expect(422);
      expect(res.body.code).toBe('brick_invalid');
    });

    it('carries a leg\'s sets through a brick', async () => {
      // bodyweight_training, not strength_training: avoids shadowing the "last session" test below, which reads back strength_training by typeKey.
      const strength = { typeKey: 'bodyweight_training', startedAt: ago(0, 1), durationSec: 1800, metrics: { sets: [{ exerciseKey: 'pull_up', reps: 8 }] } };
      const res = await t.api().post('/api/v1/activities/batch').set(a.auth).send({ brick: true, items: [run(0, 5, 30, {}, 2), strength] }).expect(201);
      const stored = await t.prisma.activity.findUnique({ where: { id: res.body.activities[1].id }, include: { sets: true } });
      expect(stored?.sets[0]).toMatchObject({ exerciseKey: 'pull_up', reps: 8 });
    });

    it('records an assisted ride without evidence or records', async () => {
      const b = await createAthlete(t, 'Ebike');
      const res = await log(t, b, { typeKey: 'cycling', startedAt: ago(0, 3), durationSec: 3600, metrics: { distanceKm: 38 }, assisted: true });
      expect(res.activity).toMatchObject({ assisted: true, status: 'accepted' });
      expect(await t.prisma.assessment.count({ where: { activityId: res.activity.id } })).toBe(0);
      expect(await t.prisma.recordEntry.count({ where: { activityId: res.activity.id } })).toBe(0);
      expect(res.xpExplanation.amount).toBeGreaterThan(0);
    });

    it('returns the last session of a type with its sets', async () => {
      await log(t, a, lift(1, 'back_squat', 100, 5));
      const res = await t.api().get('/api/v1/activities/last').query({ typeKey: 'strength_training' }).set(a.auth).expect(200);
      expect(res.body.activity.sets[0]).toMatchObject({ exerciseKey: 'back_squat', weightKg: 100, reps: 5 });
      const none = await t.api().get('/api/v1/activities/last').query({ typeKey: 'rowing' }).set(a.auth).expect(200);
      expect(none.body.activity).toBeNull();
    });
  });

  describe('bodyweight history, sleep target and steps (A8)', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Scale', { bodyweightKg: 90 });
    });

    it('scores a lift against the bodyweight on its day, and re-scores when history is added', async () => {
      const res = await log(t, a, lift(10, 'back_squat', 140, 3));
      const before = await t.prisma.assessment.findFirst({ where: { activityId: res.activity.id, typeKey: 'e1rm_squat' } });
      expect(before!.bodyweightKg).toBe(90);
      // Twelve days ago the athlete weighed 80 kg: the same squat is now a better relative result.
      const added = await t.api().post('/api/v1/progression/bodyweight').set(a.auth).send({ kg: 80, measuredAt: ago(12) }).expect(201);
      expect(added.body.rescored).toBeGreaterThan(0);
      const after = await t.prisma.assessment.findFirst({ where: { id: before!.id } });
      expect(after!.bodyweightKg).toBe(80);
      expect(after!.score).toBeGreaterThan(before!.score);
      // An older entry does not change the current bodyweight.
      const me = await t.api().get('/api/v1/me').set(a.auth).expect(200);
      expect(me.body.profile.bodyweightKg).toBe(90);
    });

    it('makes the newest entry the current bodyweight and lists the history', async () => {
      await t.api().post('/api/v1/progression/bodyweight').set(a.auth).send({ kg: 88.5 }).expect(201);
      const list = await t.api().get('/api/v1/progression/bodyweight').set(a.auth).expect(200);
      expect(list.body.current).toBe(88.5);
      // The profile's 90 kg was kept as the history's starting point when the first entry came in.
      expect(list.body.entries.map((e: { kg: number }) => e.kg)).toEqual([88.5, 90, 80]);
      await t.api().post('/api/v1/progression/bodyweight').set(a.auth).send({ kg: 12 }).expect(400);
    });

    it('removes an entry and re-scores what it covered', async () => {
      const list = await t.api().get('/api/v1/progression/bodyweight').set(a.auth).expect(200);
      const old = list.body.entries.find((e: { kg: number }) => e.kg === 80);
      await t.api().delete(`/api/v1/progression/bodyweight/${old.id}`).set(a.auth).expect(200);
      const squat = await t.prisma.assessment.findFirst({ where: { userId: a.id, typeKey: 'e1rm_squat' } });
      expect(squat!.bodyweightKg).toBe(90);
      const other = await createAthlete(t, 'Other');
      await t.api().delete(`/api/v1/progression/bodyweight/${list.body.entries[0].id}`).set(other.auth).expect(404);
    });

    it('pays a full night inside a personal sleep band', async () => {
      const night = { typeKey: 'sleep', startedAt: new Date(Date.now() - 7 * 3600_000).toISOString(), durationSec: 6.5 * 3600, metrics: {} };
      const first = await log(t, a, night);
      expect(first.xpExplanation.amount).toBe(8);
      await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ sleepTargetHours: 6.5 }).expect(200);
      const entry = await t.prisma.xpEntry.findFirst({ where: { userId: a.id, sourceType: 'habit', sourceId: { startsWith: first.activity.id } } });
      expect(entry).toMatchObject({ amount: 20, reason: expect.stringMatching(/6–8 h/) });
      await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ sleepTargetHours: 4 }).expect(400);
    });

    it('stores a personal water target and validates its range', async () => {
      const patch = (body: object) => t.api().patch('/api/v1/progression/preferences').set(a.auth).send(body);
      const set = await patch({ hydrationTargetMl: 3000 }).expect(200);
      expect(set.body).toMatchObject({ hydrationTargetMl: 3000, hydrationTargetResolvedMl: 3000 });
      await patch({ hydrationTargetMl: 100 }).expect(400);
      await patch({ hydrationTargetMl: 9000 }).expect(400);
      await patch({ hydrationTargetMl: 2500.5 }).expect(400);
      const cleared = await patch({ hydrationTargetMl: null }).expect(200);
      expect(cleared.body.hydrationTargetMl).toBeNull();
      expect(cleared.body.hydrationTargetResolvedMl).toBeGreaterThan(0);
      // A target derived from a hidden bodyweight would reveal it, so it is withheld.
      const hidden = await patch({ hideBodyweightViews: true }).expect(200);
      expect(hidden.body.hydrationTargetResolvedMl).toBeNull();
      expect((await patch({ hydrationTargetMl: 2200 }).expect(200)).body.hydrationTargetResolvedMl).toBe(2200);
      await patch({ hideBodyweightViews: false }).expect(200);
    });

    it('pays daily steps and offers the steps quest', async () => {
      const res = await log(t, a, { typeKey: 'steps', startedAt: ago(0, 1), durationSec: 0, metrics: { steps: 8200 } });
      expect(res.xpExplanation).toMatchObject({ amount: 10, reason: 'Daily steps: 7,000+' });
      const def = await t.prisma.questDefinition.findUnique({ where: { key: 'daily_steps' } });
      expect(def).not.toBeNull();
    });
  });

  describe('age grading (A9)', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Masters');
      await t.api().patch('/api/v1/me/profile').set(a.auth).send({ birthYear: new Date().getUTCFullYear() - 60 }).expect(200);
    });

    it('returns an age-graded score beside the raw one, and leaves power on the raw score', async () => {
      const res = await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'run_5k', rawValue: 25 * 60, source: 'standardized_test' }).expect(201);
      expect(res.body.ageGraded).toMatchObject({ age: 60, bracket: { key: 'm60' } });
      expect(res.body.ageGraded.gradedScore).toBeGreaterThan(res.body.score);
      const stored = await t.prisma.assessment.findUniqueOrThrow({ where: { id: res.body.assessment.id } });
      expect(stored.score).toBe(res.body.score);
      const detail = await t.api().get('/api/v1/progression/attributes/endurance').set(a.auth).expect(200);
      expect(detail.body.evidence.find((e: { id: string }) => e.id === stored.id).ageGraded.bracket.key).toBe('m60');
    });

    it('can be turned off', async () => {
      await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ ageGrading: false }).expect(200);
      const res = await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'sit_and_reach', rawValue: 20, source: 'standardized_test' }).expect(201);
      expect(res.body.ageGraded).toBeNull();
    });
  });

  describe('pause mode (A10)', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Paused');
    });

    it('pauses with a private reason and offers only gentle quests', async () => {
      await t.prisma.userQuest.deleteMany({ where: { userId: a.id } });
      const res = await t.api().post('/api/v1/progression/pause').set(a.auth).send({ reason: 'injury' }).expect(201);
      expect(res.body).toMatchObject({ paused: true, pauseReason: 'injury' });
      const quests = await t.prisma.userQuest.findMany({ where: { userId: a.id } });
      const defs = await t.prisma.questDefinition.findMany({ where: { key: { in: quests.map((q) => q.questKey) } } });
      const { isGentleQuest } = await import('@ascensis/engine');
      expect(defs.length).toBeGreaterThan(0);
      for (const d of defs) expect(isGentleQuest({ category: d.category as never, objective: d.objective as never })).toBe(true);
      await t.api().post('/api/v1/progression/pause').set(a.auth).send({ reason: 'bored' }).expect(400);
    });

    it('ends the pause and keeps it on record', async () => {
      const res = await t.api().delete('/api/v1/progression/pause').set(a.auth).expect(200);
      expect(res.body).toMatchObject({ paused: false, pausedAt: null });
      const ended = await t.prisma.progressionEvent.findFirst({ where: { userId: a.id, type: 'pause_ended' } });
      expect(ended!.payload).toMatchObject({ reason: 'injury' });
      await t.api().delete('/api/v1/progression/pause').set(a.auth).expect(409);
    });
  });

  describe('sports, grades and custom exercises (A11)', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Judoka');
    });

    it('creates a custom exercise once, and logs sets against it with records but no evidence', async () => {
      const first = await t.api().post('/api/v1/catalog/exercises/custom').set(a.auth).send({ name: 'Cable lateral raise', group: 'push', mode: 'load', muscles: ['shoulders', 'shoulders'] }).expect(201);
      expect(first.body).toMatchObject({ key: 'custom:push:load:cable_lateral_raise', muscles: ['shoulders'] });
      const again = await t.api().post('/api/v1/catalog/exercises/custom').set(a.auth).send({ name: 'Cable lateral raise', group: 'push', mode: 'load' }).expect(201);
      expect(again.body.id).toBe(first.body.id);
      const res = await log(t, a, lift(1, first.body.key, 12.5, 8));
      expect(res.activity.status).toBe('accepted');
      const evidence = await t.prisma.assessment.count({ where: { activityId: res.activity.id } });
      expect(evidence).toBe(0);
      const records = await t.prisma.recordEntry.findMany({ where: { activityId: res.activity.id } });
      expect(records.map((r) => r.key)).toContain(`e1rm:${first.body.key}`);
      const list = await t.api().get('/api/v1/catalog/exercises/custom').set(a.auth).expect(200);
      expect(list.body.items).toHaveLength(1);
      // The body map uses the muscles picked, not the whole push group.
      const body = async () => (await t.api().get('/api/v1/me/profile-stats').set(a.auth).expect(200)).body.body.muscles;
      expect(await body()).toMatchObject({ shoulders: 1, chest: 0, triceps: 0 });
      await t.api().patch(`/api/v1/catalog/exercises/custom/${first.body.id}`).set(a.auth).send({ muscles: ['shoulders', 'upper_back'] }).expect(200);
      expect(await body()).toMatchObject({ shoulders: 1, upper_back: 1 });
      await t.api().patch(`/api/v1/catalog/exercises/custom/${first.body.id}`).set(a.auth).send({ muscles: ['wings'] }).expect(400);
      await t.api().patch(`/api/v1/catalog/exercises/custom/${first.body.id}`).set(a.auth).send({}).expect(400);
      await t.api().post('/api/v1/catalog/exercises/custom').set(a.auth).send({ name: 'x', group: 'arms', mode: 'load' }).expect(400);
      // Helping muscles count half a set; one named as main too is dropped from the helpers; a one-sided patch is checked against what is stored.
      const helped = await t.api().patch(`/api/v1/catalog/exercises/custom/${first.body.id}`).set(a.auth).send({ secondaryMuscles: ['triceps', 'upper_back'] }).expect(200);
      expect(helped.body).toMatchObject({ muscles: ['shoulders', 'upper_back'], secondaryMuscles: ['triceps'] });
      expect(await body()).toMatchObject({ shoulders: 1, upper_back: 1, triceps: 0.5 });
      await t.api().patch(`/api/v1/catalog/exercises/custom/${first.body.id}`).set(a.auth).send({ secondaryMuscles: ['chest', 'abs', 'glutes', 'quads', 'hamstrings', 'calves', 'forearms', 'biceps', 'lower_back'] }).expect(400);
      await t.api().patch(`/api/v1/catalog/exercises/custom/${first.body.id}`).set(a.auth).send({ muscles: ['chest', 'shoulders', 'triceps', 'biceps', 'abs'] }).expect(400);
      await t.api().delete(`/api/v1/catalog/exercises/custom/${first.body.id}`).set(a.auth).expect(204);
    });

    it('logs judo and records a judo grade as a milestone', async () => {
      const res = await log(t, a, { typeKey: 'judo', startedAt: ago(2, 2), durationSec: 90 * 60, metrics: { rpe: 7 } });
      expect(res.activity.status).toBe('accepted');
      const m = await t.api().post('/api/v1/milestones').set(a.auth).send({ disciplineKey: 'judo', kind: 'belt', key: 'green', achievedAt: ago(30) }).expect(201);
      expect(m.body.milestone.key).toBe('green');
      const ev = await t.prisma.assessment.findFirst({ where: { userId: a.id, typeKey: 'judo_belt' } });
      expect(ev!.rawValue).toBe(3);
      await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'karate_belt', rawValue: 2, source: 'self_reported' }).expect(400);
    });

    it('accepts the new sports', async () => {
      for (const typeKey of ['climbing', 'rowing', 'yoga', 'wrestling', 'karate', 'volleyball']) {
        const res = await log(t, a, { typeKey, startedAt: ago(3, 2), durationSec: 45 * 60, metrics: {} });
        expect(res.activity.status, typeKey).toBe('accepted');
      }
    });
  });

  describe('templates and last-session numbers (A12)', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Templater');
    });

    it('creates, lists, uses and deletes a template', async () => {
      const body = { name: 'Push day', typeKey: 'strength_training', restSec: 120, payload: { exercises: [{ exerciseKey: 'bench_press', sets: [{ reps: 5, weightKg: 80 }, { reps: 5, weightKg: 80 }] }] } };
      const created = await t.api().post('/api/v1/activities/templates').set(a.auth).send(body).expect(201);
      await t.api().post('/api/v1/activities/templates').set(a.auth).send(body).expect(409);
      await t.api().post('/api/v1/activities/templates').set(a.auth).send({ ...body, name: 'Run', typeKey: 'running' }).expect(400);
      await t.api().post('/api/v1/activities/templates').set(a.auth).send({ ...body, name: 'Bad', payload: { exercises: [{ exerciseKey: 'nope', sets: [{ reps: 1 }] }] } }).expect(400);
      const used = await t.api().patch(`/api/v1/activities/templates/${created.body.id}`).set(a.auth).send({ used: true }).expect(200);
      expect(used.body.lastUsedAt).not.toBeNull();
      const list = await t.api().get('/api/v1/activities/templates').set(a.auth).expect(200);
      expect(list.body.items.map((i: { name: string }) => i.name)).toEqual(['Push day']);
      const other = await createAthlete(t, 'Nosy');
      await t.api().delete(`/api/v1/activities/templates/${created.body.id}`).set(other.auth).expect(404);
      await t.api().delete(`/api/v1/activities/templates/${created.body.id}`).set(a.auth).expect(204);
    });

    it('returns the working sets from the last session of each exercise', async () => {
      await log(t, a, lift(5, 'back_squat', 100, 5));
      await log(t, a, { ...lift(2, 'back_squat', 105, 5), metrics: { sets: [{ exerciseKey: 'back_squat', reps: 10, weightKg: 40, isWarmup: true }, { exerciseKey: 'back_squat', reps: 5, weightKg: 105 }, { exerciseKey: 'back_squat', reps: 4, weightKg: 105 }] } });
      const res = await t.api().get('/api/v1/activities/exercises/last').query({ keys: 'back_squat,deadlift' }).set(a.auth).expect(200);
      expect(res.body.exercises.back_squat.sets).toEqual([{ reps: 5, weightKg: 105, holdSec: null }, { reps: 4, weightKg: 105, holdSec: null }]);
      expect(res.body.exercises.deadlift).toBeUndefined();
    });
  });

  describe('adaptive athletes (A14)', () => {
    let a: Athlete;
    beforeAll(async () => {
      a = await createAthlete(t, 'Pusher');
    });

    it('records seated tests and adaptive sports', async () => {
      await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'push_6min', rawValue: 1400, source: 'standardized_test' }).expect(201);
      await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey: 'seated_med_ball_throw', rawValue: 5.5, source: 'standardized_test' }).expect(201);
      const res = await log(t, a, { typeKey: 'wheelchair_racing', startedAt: ago(1, 2), durationSec: 40 * 60, metrics: { distanceKm: 12 } });
      expect(res.activity.status).toBe('accepted');
    });

    it('marks attributes not applicable, which lifts power instead of dragging it', async () => {
      const before = await t.prisma.character.findUniqueOrThrow({ where: { userId: a.id } });
      const res = await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ adaptiveAthlete: true, notApplicableAttributes: ['speed', 'agility'] }).expect(200);
      expect(res.body).toMatchObject({ adaptiveAthlete: true, notApplicableAttributes: ['speed', 'agility'] });
      const after = await t.prisma.character.findUniqueOrThrow({ where: { userId: a.id } });
      expect(after.overallPower).toBeGreaterThanOrEqual(before.overallPower);
      await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ notApplicableAttributes: ['strength', 'endurance', 'speed', 'agility', 'mobility', 'explosiveness'] }).expect(400);
      await t.api().patch('/api/v1/progression/preferences').set(a.auth).send({ notApplicableAttributes: ['sleep_consistency'] }).expect(400);
    });
  });
});
