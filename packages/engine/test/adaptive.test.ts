import { describe, expect, it } from 'vitest';
import { MIN_APPLICABLE_CORE, notApplicableIssues, validNotApplicable } from '../src/config/adaptive.js';
import { computeProgression } from '../src/progression.js';
import type { ProgressionInput } from '../src/types.js';
import { evidence, MALE_80, NOW, TODAY } from './helpers.js';

const base = (over: Partial<ProgressionInput> = {}): ProgressionInput => ({
  now: NOW, today: TODAY, profile: MALE_80, disciplines: [], activities: [], evidence: [], milestones: [], totalXp: 0, ...over,
});

describe('adaptive athletes (A14)', () => {
  // A strong, fit wheelchair user: excellent upper body and aerobic engine, no running speed or agility tests.
  const ev = [
    evidence('push_6min', 1500, { daysAgo: 3 }),
    evidence('seated_med_ball_throw', 6, { daysAgo: 3 }),
    evidence('max_pullups', 22, { daysAgo: 3 }),
    evidence('back_scratch', 10, { daysAgo: 3 }),
  ];

  it('the seated tests evidence the same attributes as the standing ones', () => {
    const r = computeProgression(base({ evidence: ev }));
    const endurance = r.attributes.find((a) => a.key === 'endurance')!;
    expect(endurance.current).not.toBeNull();
  });

  it('leaves not-applicable attributes out of power instead of counting them at the prior', () => {
    const plain = computeProgression(base({ evidence: ev }));
    const adaptive = computeProgression(base({ evidence: ev, notApplicable: ['speed', 'agility'] }));
    expect(adaptive.power.physicalIndex).toBeGreaterThan(plain.power.physicalIndex);
    const speed = adaptive.power.breakdown.physical.find((t) => t.key === 'speed')!;
    expect(speed).toMatchObject({ weight: 0, note: expect.stringMatching(/Not applicable/) });
    expect(adaptive.reassessments.some((p) => p.attributeKey === 'speed')).toBe(false);
  });

  it(`always keeps at least ${MIN_APPLICABLE_CORE} core attributes counted`, () => {
    const all = ['strength', 'endurance', 'speed', 'agility', 'mobility', 'explosiveness', 'coordination', 'recovery'];
    expect(validNotApplicable(all).length).toBe(all.length - MIN_APPLICABLE_CORE);
    expect(notApplicableIssues(all)).toHaveLength(1);
    expect(notApplicableIssues(['sleep_consistency'])).toHaveLength(1);
    expect(notApplicableIssues(['speed', 'bjj.takedown_ability'])).toHaveLength(0);
  });
});
