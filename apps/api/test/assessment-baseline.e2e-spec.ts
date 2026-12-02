import { BASELINE_BATTERY, XP_RULES } from '@ascensis/engine';
import { createAthlete, createTestApp, resetData, type Athlete, type TestApp } from './helpers.js';

/** One plausible result per test used below. */
const VALUE: Record<string, number> = {
  single_leg_balance: 20, deep_squat_hold: 60, broad_jump: 200, plank_hold: 90, max_pushups: 30, resting_hr: 60,
  dead_hang: 45, sit_and_reach: 25, vertical_jump: 40, burpees_5min: 80,
};
const EXTRA = ['dead_hang', 'sit_and_reach', 'vertical_jump', 'burpees_5min'];

describe('the 10-minute baseline: XP on the first baseline day', () => {
  let t: TestApp;
  const record = async (a: Athlete, typeKey: string, inBaseline?: boolean) =>
    (await t.api().post('/api/v1/assessments').set(a.auth).send({ typeKey, rawValue: VALUE[typeKey], ...(inBaseline === undefined ? {} : { inBaseline }) }).expect(201)).body.xpAwarded as number;
  const open = async (a: Athlete) => (await t.api().get('/api/v1/assessments/catalog').set(a.auth).expect(200)).body.baselineXpOpen as boolean;
  // Moves every assessment XP entry to a past day, as if the baseline happened before today.
  const yesterday = async (a: Athlete) => {
    const user = await t.prisma.user.findFirstOrThrow({ where: { email: a.email } });
    await t.prisma.xpEntry.updateMany({ where: { userId: user.id, sourceType: 'assessment' }, data: { localDate: '2000-01-01' } });
  };

  beforeAll(async () => {
    t = await createTestApp();
    await resetData(t.prisma);
  });
  afterAll(() => t.close());

  it('pays every test of a first baseline, then stops at the baseline cap', async () => {
    const a = await createAthlete(t, 'Baseliner');
    expect(await open(a)).toBe(true);
    const paid = [];
    for (const key of BASELINE_BATTERY) paid.push(await record(a, key, true));
    expect(paid).toEqual(BASELINE_BATTERY.map(() => XP_RULES.assessment.xp));
    expect(BASELINE_BATTERY.length).toBe(XP_RULES.assessment.baselineMaxPerDay);
    expect(await record(a, 'dead_hang', true)).toBe(0);
    expect(await open(a)).toBe(true);
  });

  it('uses the normal cap on any later baseline day', async () => {
    const a = await createAthlete(t, 'Second day');
    for (const key of BASELINE_BATTERY.slice(0, 2)) await record(a, key, true);
    await yesterday(a);
    expect(await open(a)).toBe(false);
    const paid = [];
    for (const key of EXTRA) paid.push(await record(a, key, true));
    expect(paid.filter((x) => x > 0).length).toBe(XP_RULES.assessment.maxPerDay);
  });

  it('keeps the normal cap for results outside the baseline', async () => {
    const a = await createAthlete(t, 'Regular');
    const paid = [];
    for (const key of EXTRA) paid.push(await record(a, key));
    expect(paid.filter((x) => x > 0).length).toBe(XP_RULES.assessment.maxPerDay);
    // Plain results do not use up the exemption.
    expect(await open(a)).toBe(true);
  });
});
