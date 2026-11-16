/**
 * Seeds world content (quests, achievements, realms, heroes, lore) from the
 * engine's defaults. Idempotent: safe to run on every deploy. Existing rows
 * are updated in place, so content edited by staff under a different key is
 * left untouched.
 *
 * It creates no athletes and no activity data — except, optionally, one
 * staff account when SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD are set.
 */
import 'dotenv/config';
import { editionContent, getEdition, questSafetyIssues, setEdition } from '@ascensis/engine';
import { hash } from '@node-rs/argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { type Prisma, PrismaClient } from '../src/generated/prisma/client.js';

const json = (v: unknown): Prisma.InputJsonValue => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

/** Seeds the content of the current edition (see `setEdition`). */
export async function seedContent(prisma: PrismaClient): Promise<Record<string, number>> {
  const { achievements: DEFAULT_ACHIEVEMENTS, quests: DEFAULT_QUESTS, universes: DEFAULT_UNIVERSES, heroes: DEFAULT_HEROES, lore: DEFAULT_LORE } = editionContent();
  for (const a of DEFAULT_ACHIEVEMENTS) {
    const data = { title: a.title, description: a.description, category: a.category, xp: a.xp, icon: a.icon, condition: json(a.condition) };
    await prisma.achievementDefinition.upsert({ where: { key: a.key }, create: { key: a.key, ...data }, update: data });
  }

  for (const q of DEFAULT_QUESTS) {
    const issues = questSafetyIssues(q);
    if (issues.length > 0) throw new Error(`Quest "${q.key}" fails the safety guardrails: ${issues.map((i) => i.message).join(' ')}`);
    const data = {
      category: q.category, title: q.title, description: q.description, lore: q.lore ?? null, objective: json(q.objective), reward: json(q.reward),
      minLevel: q.minLevel ?? 1, disciplineKey: q.disciplineKey ?? null, rediscoveryOnly: q.rediscoveryOnly ?? false, startsOn: q.startsOn ?? null, endsOn: q.endsOn ?? null,
    };
    await prisma.questDefinition.upsert({ where: { key: q.key }, create: { key: q.key, ...data }, update: data });
  }

  for (const [order, u] of DEFAULT_UNIVERSES.entries()) {
    const data = { name: u.name, tagline: u.tagline, description: u.description, disciplineKeys: u.disciplineKeys ? json(u.disciplineKeys) : undefined, defaultMetric: u.defaultMetric, palette: json(u.palette), isDefault: u.isDefault ?? false, order };
    await prisma.universe.upsert({ where: { key: u.key }, create: { key: u.key, ...data }, update: data });
  }

  for (const [order, h] of DEFAULT_HEROES.entries()) {
    const data = {
      name: h.name, epithet: h.epithet, archetype: h.archetype, raceKey: h.raceKey, classKey: h.classKey, rankKey: h.rankKey, lore: h.lore, quote: h.quote,
      attributes: json(h.attributes), disciplineKey: h.disciplineKey ?? null, palette: json(h.palette), order,
    };
    await prisma.hero.upsert({ where: { key: h.key }, create: { key: h.key, ...data }, update: data });
  }

  for (const l of DEFAULT_LORE) {
    const data = { kind: l.kind, title: l.title, subtitle: l.subtitle ?? null, body: l.body, order: l.order, unlock: l.unlock ? json(l.unlock) : undefined };
    await prisma.loreEntry.upsert({ where: { key: l.key }, create: { key: l.key, ...data }, update: data });
  }

  return { achievements: DEFAULT_ACHIEVEMENTS.length, quests: DEFAULT_QUESTS.length, universes: DEFAULT_UNIVERSES.length, heroes: DEFAULT_HEROES.length, lore: DEFAULT_LORE.length };
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set.');
  setEdition(process.env.EDITION ?? 'fantasy');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    const counts = await seedContent(prisma);
    console.log(`Seeded ${getEdition()} content:`, counts);

    const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.SEED_ADMIN_PASSWORD;
    if (email && password) {
      if (password.length < 10) throw new Error('SEED_ADMIN_PASSWORD must be at least 10 characters.');
      const passwordHash = await hash(password, { algorithm: 2, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
      await prisma.user.upsert({
        where: { email },
        create: { email, passwordHash, role: 'ADMIN', profile: { create: { displayName: 'Warden' } } },
        update: { role: 'ADMIN' },
      });
      console.log(`Staff account ready: ${email}`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

// Run only when executed directly (the integration tests import seedContent).
if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
