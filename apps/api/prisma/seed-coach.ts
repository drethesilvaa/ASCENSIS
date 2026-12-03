/**
 * Development-only coaching scenario for the Fase 0 UI audit.
 *
 * This is intentionally separate from prisma/seed.ts: it creates a small,
 * realistic coach roster without changing production/content seed behaviour.
 * It is idempotent by stable email addresses and named records.
 */
import 'dotenv/config';
import { addDays } from '@ascensis/engine';
import { hash } from '@node-rs/argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../src/generated/prisma/client.js';

const PASSWORD = 'CoachAudit2026!';
const COACH_EMAIL = 'coach.audit@ascensis.test';
const ATHLETES: readonly { email: string; name: string; status: string; consent: boolean; blocked?: boolean }[] = [
  { email: 'ana.audit@ascensis.test', name: 'Ana Costa', status: 'verified', consent: true },
  { email: 'beatriz.audit@ascensis.test', name: 'Beatriz Santos', status: 'verified', consent: false },
  { email: 'carla.audit@ascensis.test', name: 'Carla Martins', status: 'pending', consent: false },
  { email: 'diana.audit@ascensis.test', name: 'Diana Ferreira', status: 'verified', consent: true, blocked: true },
] as const;

const json = (value: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

async function user(prisma: PrismaClient, email: string, displayName: string) {
  const passwordHash = await hash(PASSWORD, { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
  return prisma.user.upsert({
    where: { email },
    create: { email, passwordHash, emailVerifiedAt: new Date(), profile: { create: { displayName, language: 'pt', timezone: 'Europe/Lisbon', utcOffsetMinutes: 0, onboardedAt: new Date() } }, character: { create: { name: displayName, appearance: {} } } },
    update: { passwordHash, emailVerifiedAt: new Date(), profile: { upsert: { create: { displayName, language: 'pt', timezone: 'Europe/Lisbon', utcOffsetMinutes: 0, onboardedAt: new Date() }, update: { displayName, language: 'pt', onboardedAt: new Date() } } }, character: { upsert: { create: { name: displayName, appearance: {} }, update: { name: displayName } } } },
  });
}

async function attestation(prisma: PrismaClient, coachId: string, athleteId: string, status: string) {
  const existing = await prisma.coachAttestation.findFirst({ where: { coachId, athleteId, disciplineKey: 'strength' } });
  if (existing) return prisma.coachAttestation.update({ where: { id: existing.id }, data: { status, decidedAt: status === 'verified' ? new Date() : null, decisionNote: status === 'verified' ? 'Cenário de auditoria aprovado.' : null } });
  return prisma.coachAttestation.create({ data: { coachId, athleteId, disciplineKey: 'strength', status, decidedAt: status === 'verified' ? new Date() : null, decisionNote: status === 'verified' ? 'Cenário de auditoria aprovado.' : null } });
}

async function workout(prisma: PrismaClient, coachId: string, athleteId: string, name: string, dueOn: string, status: string) {
  const payload = json({ exercises: [{ exerciseKey: 'barbell_back_squat', sets: [{ reps: 8, weightKg: 50 }, { reps: 8, weightKg: 50 }, { reps: 8, weightKg: 50 }] }] });
  const existing = await prisma.coachWorkout.findFirst({ where: { coachId, athleteId, name } });
  if (existing) return prisma.coachWorkout.update({ where: { id: existing.id }, data: { kind: 'strength', typeKey: 'strength_training', payload, dueOn, status } });
  return prisma.coachWorkout.create({ data: { coachId, athleteId, kind: 'strength', typeKey: 'strength_training', name, payload, dueOn, status } });
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('seed-coach.ts is for development only.');
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set.');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const coach = await user(prisma, COACH_EMAIL, 'Marta Silva — Coach');
    await prisma.entitlement.upsert({
      where: { userId_feature_source: { userId: coach.id, feature: 'coach', source: 'comp' } },
      create: { userId: coach.id, feature: 'coach', source: 'comp', reference: 'coach-ui-audit' },
      update: { reference: 'coach-ui-audit', expiresAt: null },
    });
    await prisma.userDiscipline.upsert({ where: { userId_disciplineKey: { userId: coach.id, disciplineKey: 'strength' } }, create: { userId: coach.id, disciplineKey: 'strength', isPrimary: true }, update: { isPrimary: true } });

    const athletes = [];
    for (const data of ATHLETES) {
      const athlete = await user(prisma, data.email, data.name);
      await prisma.userDiscipline.upsert({ where: { userId_disciplineKey: { userId: athlete.id, disciplineKey: 'strength' } }, create: { userId: athlete.id, disciplineKey: 'strength', isPrimary: true }, update: { isPrimary: true } });
      await attestation(prisma, coach.id, athlete.id, data.status);
      if (data.consent) await prisma.coachConsent.upsert({ where: { coachId_clientId: { coachId: coach.id, clientId: athlete.id } }, create: { coachId: coach.id, clientId: athlete.id }, update: { revokedAt: null } });
      else await prisma.coachConsent.deleteMany({ where: { coachId: coach.id, clientId: athlete.id } });
      if (data.blocked) await prisma.block.upsert({ where: { blockerId_blockedId: { blockerId: coach.id, blockedId: athlete.id } }, create: { blockerId: coach.id, blockedId: athlete.id }, update: {} });
      else await prisma.block.deleteMany({ where: { OR: [{ blockerId: coach.id, blockedId: athlete.id }, { blockerId: athlete.id, blockedId: coach.id }] } });
      athletes.push(athlete);
    }

    const monday = new Date();
    monday.setUTCHours(12, 0, 0, 0);
    monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
    const startsOn = monday.toISOString().slice(0, 10);
    const ana = athletes[0]!;
    const beatriz = athletes[1]!;
    await workout(prisma, coach.id, ana.id, 'Força — pernas e core', addDays(startsOn, -2), 'done');
    await workout(prisma, coach.id, ana.id, 'Força — parte superior', addDays(startsOn, 1), 'assigned');
    await workout(prisma, coach.id, beatriz.id, 'Força — técnica', addDays(startsOn, 0), 'assigned');

    const planName = 'Base de força — 4 semanas';
    const existingPlan = await prisma.coachPlan.findFirst({ where: { coachId: coach.id, athleteId: ana.id, name: planName } });
    const plan = existingPlan ?? await prisma.coachPlan.create({ data: { coachId: coach.id, athleteId: ana.id, name: planName, note: 'Plano criado para testar a navegação do Coach.', weeks: 4, startsOn } });
    if (!existingPlan) {
      await prisma.coachWorkout.createMany({ data: [0, 2, 7, 9].map((offset, index) => ({ coachId: coach.id, athleteId: ana.id, planId: plan.id, kind: 'strength', typeKey: 'strength_training', name: `Semana ${Math.floor(offset / 7) + 1} — sessão ${index + 1}`, dueOn: addDays(startsOn, offset), week: Math.floor(offset / 7) + 1, day: offset % 7, payload: json({ exercises: [{ exerciseKey: 'barbell_back_squat', sets: [{ reps: 8, weightKg: 50 }] }] }) })) });
    }

    await prisma.coachClient.upsert({
      where: { coachId_athleteId: { coachId: coach.id, athleteId: ana.id } },
      create: { coachId: coach.id, athleteId: ana.id, status: 'active', goals: 'Ganhar força e preparar a primeira competição.', privateNotes: 'Verificar recuperação depois dos treinos de pernas.', tags: ['online', 'força'], startedOn: addDays(startsOn, -28) },
      update: { status: 'active', goals: 'Ganhar força e preparar a primeira competição.', privateNotes: 'Verificar recuperação depois dos treinos de pernas.', tags: ['online', 'força'] },
    });
    await prisma.coachClient.upsert({
      where: { coachId_athleteId: { coachId: coach.id, athleteId: beatriz.id } },
      create: { coachId: coach.id, athleteId: beatriz.id, status: 'paused', goals: 'Retomar consistência sem pressa.', privateNotes: 'Pediu uma semana mais leve.', tags: ['pausa'], startedOn: addDays(startsOn, -14) },
      update: { status: 'paused', goals: 'Retomar consistência sem pressa.', privateNotes: 'Pediu uma semana mais leve.', tags: ['pausa'] },
    });

    for (const [weekStart, energy, sleep, soreness, stress, note] of [
      [startsOn, 4, 4, 2, 2, 'Boa semana, consegui manter o plano.'],
      [addDays(startsOn, -7), 2, 3, 4, 3, 'A recuperação ficou mais difícil no fim da semana.'],
    ] as const) {
      const checkIn = await prisma.coachCheckIn.upsert({ where: { athleteId_weekStart: { athleteId: ana.id, weekStart } }, create: { athleteId: ana.id, weekStart, energy, sleep, soreness, stress, adherence: energy === 2 ? 3 : 4, win: 'Completei duas sessões.', struggle: note, note }, update: { energy, sleep, soreness, stress, adherence: energy === 2 ? 3 : 4, win: 'Completei duas sessões.', struggle: note, note } });
      if (!(await prisma.coachComment.findFirst({ where: { checkInId: checkIn.id, coachId: coach.id } }))) await prisma.coachComment.create({ data: { coachId: coach.id, athleteId: ana.id, authorId: coach.id, checkInId: checkIn.id, body: weekStart === startsOn ? 'Excelente consistência. Mantém o foco na recuperação.' : 'Vamos reduzir a intensidade e proteger o descanso.', draftedBy: 'human' } });
    }

    const mealName = 'Orientações da Marta — Ana';
    let mealPlan = await prisma.coachMealPlan.findFirst({ where: { coachId: coach.id, athleteId: ana.id, name: mealName } });
    if (!mealPlan) mealPlan = await prisma.coachMealPlan.create({ data: { coachId: coach.id, athleteId: ana.id, name: mealName, note: 'Escolhe opções simples e ajusta com o teu nutricionista.', targets: json({ training: { kcal: 2200, proteinG: 130, waterL: 2.2 }, rest: { kcal: 2000, proteinG: 130, waterL: 2 } }) } });
    else await prisma.coachMealPlan.update({ where: { id: mealPlan.id }, data: { active: true, note: 'Escolhe opções simples e ajusta com o teu nutricionista.', targets: json({ training: { kcal: 2200, proteinG: 130, waterL: 2.2 }, rest: { kcal: 2000, proteinG: 130, waterL: 2 } }) } });
    await prisma.coachMeal.deleteMany({ where: { planId: mealPlan.id } });
    await prisma.coachMeal.createMany({ data: [
      { planId: mealPlan.id, dayType: 'any', order: 0, name: 'Pequeno-almoço', description: 'Iogurte natural, aveia e fruta.', time: '08:00', alternatives: ['Ovos, pão e fruta'] },
      { planId: mealPlan.id, dayType: 'training', order: 1, name: 'Pré-treino', description: 'Banana e uma fonte simples de hidratos.', time: '16:30', alternatives: [] },
      { planId: mealPlan.id, dayType: 'rest', order: 1, name: 'Lanche', description: 'Queijo fresco e fruta.', time: '16:30', alternatives: ['Iogurte e frutos secos'] },
      { planId: mealPlan.id, dayType: 'any', order: 2, name: 'Jantar', description: 'Proteína, legumes e arroz ou batata.', time: '20:00', alternatives: [] },
    ] });

    console.log(JSON.stringify({ coach: { email: COACH_EMAIL, password: PASSWORD }, athletes: ATHLETES.map((a) => ({ email: a.email, password: PASSWORD })), planId: plan.id, mealPlanId: mealPlan.id, seeded: { profile: true, checkIns: 2, mealPlan: true, progressPhotos: 0 } }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
