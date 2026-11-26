import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/bootstrap.js';
import { PrismaService } from '../src/common/prisma.service.js';

export interface TestApp {
  app: INestApplication<App>;
  prisma: PrismaService;
  api: () => ReturnType<typeof request>;
  close: () => Promise<void>;
}

export async function createTestApp(): Promise<TestApp> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  const prisma = app.get(PrismaService);
  return { app, prisma, api: () => request(app.getHttpServer()), close: () => app.close() };
}

/** Remove every athlete-owned row, keeping world content. */
export async function resetData(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "User", "Guild", "Challenge", "Influencer" RESTART IDENTITY CASCADE');
}

let counter = 0;
const unique = () => `${Date.now().toString(36)}${(counter++).toString(36)}`;

export interface Athlete {
  id: string;
  email: string;
  password: string;
  token: string;
  refreshToken: string;
  auth: { Authorization: string };
}

export async function registerAthlete(t: TestApp, name = 'Tester'): Promise<Athlete> {
  const email = `${name.toLowerCase().replace(/[^a-z]/g, '')}-${unique()}@example.test`;
  const password = 'a-long-enough-password';
  const registered = await t.api().post('/api/v1/auth/register').send({ email, password, displayName: name }).expect(201);
  // New accounts must verify their email before using the API: verify, then sign in for a full session.
  await t.prisma.user.update({ where: { id: registered.body.user.id }, data: { emailVerifiedAt: new Date() } });
  const res = await t.api().post('/api/v1/auth/login').send({ email, password }).expect(200);
  return { id: res.body.user.id, email, password, token: res.body.accessToken, refreshToken: res.body.refreshToken, auth: { Authorization: `Bearer ${res.body.accessToken}` } };
}

/** Register without verifying the email: the session only reaches the routes open to unverified accounts. */
export async function registerUnverified(t: TestApp, name = 'Unverified'): Promise<Athlete> {
  const email = `${name.toLowerCase().replace(/[^a-z]/g, '')}-${unique()}@example.test`;
  const password = 'a-long-enough-password';
  const res = await t.api().post('/api/v1/auth/register').send({ email, password, displayName: name }).expect(201);
  return { id: res.body.user.id, email, password, token: res.body.accessToken, refreshToken: res.body.refreshToken, auth: { Authorization: `Bearer ${res.body.accessToken}` } };
}

/** Register, onboard and create a character, an athlete ready to log activities. */
export async function createAthlete(
  t: TestApp,
  name = 'Tester',
  opts: { bodyweightKg?: number | null; sex?: string; disciplines?: { key: string; isPrimary?: boolean; declaredYears?: number }[] } = {},
): Promise<Athlete> {
  const athlete = await registerAthlete(t, name);
  await t
    .api()
    .post('/api/v1/me/onboarding')
    .set(athlete.auth)
    .send({ sex: opts.sex ?? 'male', birthYear: 1995, heightCm: 180, bodyweightKg: opts.bodyweightKg === undefined ? 80 : opts.bodyweightKg, utcOffsetMinutes: NOON_OFFSET, disciplines: opts.disciplines ?? [] })
    .expect(201);
  await t.api().post('/api/v1/character').set(athlete.auth).send({ name: `${name} ${unique().slice(-4)}` }).expect(201);
  return athlete;
}

/**
 * Test athletes live in a timezone where it is currently about noon, so
 * "today", "yesterday" and week boundaries never depend on when the suite runs.
 */
export const NOON_OFFSET = (12 - new Date().getUTCHours()) * 60;

/** ISO instant `days` ago, `hoursBeforeNow` hours earlier than the current time of day. */
export function ago(days: number, hoursBeforeNow = 2): string {
  return new Date(Date.now() - days * 86_400_000 - hoursBeforeNow * 3_600_000).toISOString();
}

/** The athlete-local calendar date `days` ago. */
export function localDay(days = 0): string {
  return new Date(Date.now() + NOON_OFFSET * 60_000 - days * 86_400_000).toISOString().slice(0, 10);
}

export const run = (days: number, distanceKm: number, minutes: number, extra: Record<string, unknown> = {}, hoursBeforeNow = 2) => ({
  typeKey: 'running',
  startedAt: ago(days, hoursBeforeNow),
  durationSec: minutes * 60,
  metrics: { distanceKm, ...extra },
});

export const lift = (days: number, exerciseKey: string, weightKg: number, reps: number, hoursBeforeNow = 3) => ({
  typeKey: 'strength_training',
  startedAt: ago(days, hoursBeforeNow),
  durationSec: 45 * 60,
  metrics: { sets: [{ exerciseKey, weightKg, reps }] },
});

export async function log(t: TestApp, athlete: Athlete, body: Record<string, unknown>, expected = 201) {
  return (await t.api().post('/api/v1/activities').set(athlete.auth).send(body).expect(expected)).body;
}

export async function makeAdmin(t: TestApp, name = 'Warden'): Promise<Athlete> {
  const athlete = await registerAthlete(t, name);
  await t.prisma.user.update({ where: { id: athlete.id }, data: { role: 'ADMIN' } });
  // The role is carried in the access token, so sign in again.
  const res = await t.api().post('/api/v1/auth/login').send({ email: athlete.email, password: athlete.password }).expect(200);
  return { ...athlete, token: res.body.accessToken, auth: { Authorization: `Bearer ${res.body.accessToken}` } };
}

/** Give an account free access to paid features (what staff do for creators and partners). */
export async function grantPlan(t: TestApp, athlete: Athlete, features: ('coach' | 'organisations')[] = ['coach', 'organisations']) {
  for (const feature of features) {
    await t.prisma.entitlement.create({ data: { userId: athlete.id, feature, source: 'comp', reference: 'test' } });
  }
  return athlete;
}

export async function overview(t: TestApp, athlete: Athlete) {
  return (await t.api().get('/api/v1/progression').set(athlete.auth).expect(200)).body;
}
