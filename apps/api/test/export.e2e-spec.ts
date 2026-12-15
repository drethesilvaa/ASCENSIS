import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAthlete, createTestApp, resetData, type TestApp } from './helpers.js';

describe('GET /me/export', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); await resetData(t.prisma); });
  afterAll(async () => { await t.close(); });

  it('includes what the athlete owns, leaves secrets out and stays valid JSON', async () => {
    const a = await createAthlete(t, 'Exporter');
    const other = await createAthlete(t, 'Other');
    const userId = a.id;
    await t.prisma.bodyweightEntry.create({ data: { userId, kg: 80.5, measuredAt: new Date(), localDate: '2026-12-15' } });
    await t.prisma.bodyweightEntry.create({ data: { userId: other.id, kg: 99, measuredAt: new Date(), localDate: '2026-12-15' } });
    await t.prisma.customExercise.create({ data: { userId, key: 'custom:zercher', name: 'Zercher squat', movementGroup: 'squat' } });
    await t.prisma.workoutTemplate.create({ data: { userId, name: 'Push day', typeKey: 'strength', payload: { exercises: [] } } });
    await t.prisma.notification.create({ data: { userId, category: 'quest', title: 'Quest done', body: 'Well done' } });
    await t.prisma.notificationPreference.create({ data: { userId, category: 'quest', inApp: true, push: false } });
    await t.prisma.gameResult.create({ data: { userId, gameKey: 'sudoku', level: 'easy', puzzle: 'p1', durationSeconds: 90, points: 10, localDate: '2026-12-15' } });
    await t.prisma.importJob.create({ data: { userId, source: 'hevy' } });
    await t.prisma.externalConnection.create({ data: { userId, provider: 'strava', accessTokenEncrypted: 'SECRET-ACCESS', refreshTokenEncrypted: 'SECRET-REFRESH' } });

    const mine = await t.prisma.activity.create({ data: { userId, typeKey: 'strength_training', category: 'fitness', startedAt: new Date(), durationSec: 600, localDate: '2026-12-15', metrics: {} } });
    const theirs = await t.prisma.activity.create({ data: { userId: other.id, typeKey: 'strength_training', category: 'fitness', startedAt: new Date(), durationSec: 600, localDate: '2026-12-15', metrics: {} } });
    await t.prisma.activityPhoto.create({ data: { userId, activityId: mine.id, data: Buffer.from('jpeg-bytes'), mimeType: 'image/jpeg', byteSize: 10, caption: 'Leg day' } });
    await t.prisma.activityRoute.create({ data: { activityId: mine.id, userId, polyline: 'abc123', points: 3 } });
    await t.prisma.savedRoute.create({ data: { userId, name: 'River loop', typeKey: 'run', polyline: 'xyz', distanceM: 5000 } });
    await t.prisma.recordEntry.create({ data: { userId, activityId: mine.id, key: 'back_squat_1rm', label: 'Back squat', value: 140, unit: 'kg', better: 'higher', achievedAt: new Date(), localDate: '2026-12-15', isRecord: true } });
    await t.prisma.progressionEvent.create({ data: { userId, type: 'level_up', payload: { level: 2 } } });
    await t.prisma.specializationRating.create({ data: { userId, disciplineKey: 'powerlifting', power: 1200, confidence: 0.5, confidenceLevel: 'medium' } });
    await t.prisma.detectedActivity.create({ data: { userId, provider: 'health_connect', externalId: 'ext-1', typeKey: 'run', startedAt: new Date(), durationSec: 1800, payload: {} } });
    await t.prisma.healthConnection.create({ data: { userId, provider: 'health_connect' } });
    await t.prisma.entitlement.create({ data: { userId, feature: 'coach', source: 'comp', grantedBy: other.id } });
    await t.prisma.activityReaction.create({ data: { activityId: theirs.id, userId, emoji: '🔥' } });
    const challenge = await t.prisma.challenge.create({ data: { scope: 'community', title: 'December grind', objective: {}, startsOn: '2026-12-01', endsOn: '2026-12-31' } });
    await t.prisma.challengeParticipant.create({ data: { challengeId: challenge.id, userId } });
    const organisation = await t.prisma.organisation.create({ data: { ownerId: other.id, name: 'Iron Club' } });
    await t.prisma.organisationMember.create({ data: { organisationId: organisation.id, userId } });
    const pair = await t.prisma.friendQuestPair.create({ data: { periodKey: '2026-W51', questKey: 'train_together' } });
    await t.prisma.friendQuestMember.create({ data: { pairId: pair.id, userId, periodKey: '2026-W51' } });

    const res = await t.api().get('/api/v1/me/export').set(a.auth).expect(200);
    const text = JSON.stringify(res.body);
    expect(JSON.parse(text)).toEqual(res.body);

    expect(res.body.bodyweight).toHaveLength(1);
    expect(res.body.bodyweight[0].kg).toBe(80.5);
    expect(res.body.customExercises.map((e: { key: string }) => e.key)).toEqual(['custom:zercher']);
    expect(res.body.workoutTemplates.map((w: { name: string }) => w.name)).toEqual(['Push day']);
    expect(res.body.notifications.items).toHaveLength(1);
    expect(res.body.notifications.preferences).toHaveLength(1);
    expect(res.body.gameResults).toHaveLength(1);
    expect(res.body.importJobs).toHaveLength(1);
    expect(res.body.connections.external.map((c: { provider: string }) => c.provider)).toEqual(['strava']);
    expect(res.body.activityPhotos).toHaveLength(1);
    expect(res.body.activityPhotos[0]).toMatchObject({ activityId: mine.id, caption: 'Leg day', base64: Buffer.from('jpeg-bytes').toString('base64') });
    expect(res.body.activityRoutes.map((r: { polyline: string }) => r.polyline)).toEqual(['abc123']);
    expect(res.body.savedRoutes.map((r: { name: string }) => r.name)).toEqual(['River loop']);
    expect(res.body.records.map((r: { key: string }) => r.key)).toEqual(['back_squat_1rm']);
    expect(res.body.progressionEvents.map((e: { type: string }) => e.type)).toEqual(['level_up']);
    expect(res.body.specializationRatings.map((r: { disciplineKey: string }) => r.disciplineKey)).toEqual(['powerlifting']);
    expect(res.body.detectedActivities.map((d: { externalId: string }) => d.externalId)).toEqual(['ext-1']);
    expect(res.body.connections.health.map((c: { provider: string }) => c.provider)).toEqual(['health_connect']);
    expect(res.body.entitlements).toHaveLength(1);
    expect(res.body.entitlements[0]).toMatchObject({ feature: 'coach', source: 'comp' });
    expect(res.body.entitlements[0]).not.toHaveProperty('grantedBy');
    expect(res.body.reactionsGiven.map((r: { emoji: string }) => r.emoji)).toEqual(['🔥']);
    expect(res.body.challenges.map((c: { challenge: { title: string } }) => c.challenge.title)).toEqual(['December grind']);
    expect(res.body.organisations.map((o: { organisation: { name: string } }) => o.organisation.name)).toEqual(['Iron Club']);
    expect(res.body.friendQuests.map((q: { pair: { questKey: string } }) => q.pair.questKey)).toEqual(['train_together']);

    expect(text).not.toContain('SECRET-');
    expect(text).not.toContain(other.id);
    expect(text).not.toMatch(/passwordHash/);
  });
});
