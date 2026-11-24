import { describe, expect, it } from 'vitest';
import { scoreAssessment } from '../src/assessments/score.js';
import { checkGrade, currentGrade, gradeOutlook, gradeTimeline, matHoursSince, offeredSteps, youthTransitionDue, type GradeRecord } from '../src/belts/journey.js';
import { getDiscipline, gradeLabel, ladderLevel, maxStripesFor } from '../src/config/disciplines.js';
import { activity, daysAgo, MALE_80 } from './helpers.js';

const bjj = getDiscipline('bjj')!;
const judo = getDiscipline('judo')!;
const at = (date: string) => `${date}T12:00:00.000Z`;
const rec = (stepKey: string, stripes: number, date: string, extra: Partial<GradeRecord> = {}): GradeRecord => ({ stepKey, stripes, achievedAt: at(date), ...extra });
const self = (level: number) => scoreAssessment('bjj_belt', level, { profile: MALE_80, source: 'self_reported' }).score!;
const verified = (level: number) => scoreAssessment('bjj_belt', level, { profile: MALE_80, source: 'verified_competition' }).score!;

describe('BJJ belt ladder', () => {
  it('has the IBJJF adult belts, black belt degrees, coral and red belts, and 13 youth belts', () => {
    const steps = bjj.milestoneLadder!.steps;
    expect(steps.filter((s) => s.track === 'youth')).toHaveLength(12); // + white, shared with adults
    expect(steps.map((s) => s.key)).toEqual(expect.arrayContaining(['white', 'grey_white', 'green_black', 'blue', 'purple', 'brown', 'black', 'coral_7', 'coral_8', 'red_9', 'red_10']));
    expect(maxStripesFor(bjj, 'blue')).toBe(4);
    expect(maxStripesFor(bjj, 'black')).toBe(6);
    expect(maxStripesFor(bjj, 'coral_7')).toBe(0);
  });

  it('keeps every grade in order on the level scale', () => {
    const levels = bjj.milestoneLadder!.steps.map((s) => ladderLevel(bjj, s.key, maxStripesFor(bjj, s.key))!);
    const youth = bjj.milestoneLadder!.steps.filter((s) => s.track === 'youth').map((s) => ladderLevel(bjj, s.key, 4)!);
    expect(Math.max(...youth)).toBeLessThan(1); // every youth belt sits below blue
    expect(ladderLevel(bjj, 'black', 6)).toBe(4.6);
    expect(ladderLevel(bjj, 'coral_7')).toBeGreaterThan(4.6);
    expect(Math.max(...levels)).toBe(5);
  });

  it('names stripes, degrees and dan grades', () => {
    expect(gradeLabel(bjj, 'blue', 2)).toBe('Blue belt, 2 stripes');
    expect(gradeLabel(bjj, 'purple', 1)).toBe('Purple belt, 1 stripe');
    expect(gradeLabel(bjj, 'black', 3)).toBe('Black belt, 3rd degree');
    expect(gradeLabel(bjj, 'black')).toBe('Black belt');
    expect(gradeLabel(judo, 'black', 1)).toBe('Black belt, 2nd dan');
  });

  it('keeps belt order for self-reported belts: a brown belt never scores like a black belt', () => {
    const brown4 = self(ladderLevel(bjj, 'brown', 4)!);
    const black = self(ladderLevel(bjj, 'black')!);
    const blue = self(ladderLevel(bjj, 'blue')!);
    expect(black).toBeGreaterThan(brown4);
    expect(brown4).toBeGreaterThan(blue);
    expect(black).toBeLessThanOrEqual(80);
    // Verified (coach or staff) counts in full.
    expect(verified(ladderLevel(bjj, 'black')!)).toBe(92);
    expect(self(0)).toBe(15);
  });
});

describe('belt journey', () => {
  const history = [rec('white', 0, '2019-01-10'), rec('white', 2, '2019-09-01'), rec('blue', 0, '2020-06-01'), rec('blue', 1, '2021-01-15'), rec('purple', 0, '2022-08-01')];

  it('finds the current belt and when it was awarded, independent of stripes', () => {
    const now = currentGrade(bjj, [...history, rec('purple', 2, '2023-05-01')])!;
    expect(now).toMatchObject({ stepKey: 'purple', stripes: 2, since: at('2022-08-01'), lastMarkAt: at('2023-05-01') });
  });

  it('groups the history into a timeline of belts', () => {
    const t = gradeTimeline(bjj, history);
    expect(t.map((e) => e.stepKey)).toEqual(['white', 'blue', 'purple']);
    expect(t[0]).toMatchObject({ from: at('2019-01-10'), to: at('2020-06-01') });
    expect(t[1]!.marks).toHaveLength(2);
    expect(t[2]!.to).toBeNull();
  });

  it('flags a promotion faster than the IBJJF minimum, unless a coach recorded it', () => {
    const early = rec('purple', 0, '2021-06-01'); // 12 months at blue; 24 required
    expect(checkGrade(bjj, early, history.slice(0, 4)).map((i) => i.code)).toContain('short_time_in_grade');
    expect(checkGrade(bjj, early, history.slice(0, 4), { byCoach: true }).map((i) => i.code)).not.toContain('short_time_in_grade');
    expect(checkGrade(bjj, rec('purple', 0, '2022-08-01'), history.slice(0, 4))).toEqual([]);
  });

  it('measures stripes on the lower belt from the promotion, not the last stripe', () => {
    // Blue on 2020-06-01, a stripe on 2021-01-15: purple on 2022-07-01 is 25 months after the promotion.
    expect(checkGrade(bjj, rec('purple', 0, '2022-07-01'), history.slice(0, 4)).map((i) => i.code)).not.toContain('short_time_in_grade');
  });

  it('checks black belt degrees against the time since the previous degree', () => {
    const black = [rec('black', 0, '2015-01-01'), rec('black', 1, '2018-02-01')];
    expect(checkGrade(bjj, rec('black', 2, '2019-01-01'), black).map((i) => i.code)).toContain('short_time_in_grade');
    expect(checkGrade(bjj, rec('black', 2, '2021-03-01'), black)).toEqual([]);
  });

  it('flags a belt below the minimum age, using the birth year only', () => {
    // Born 2008: in 2023 they were 14 or 15, certainly under 16.
    expect(checkGrade(bjj, rec('blue', 0, '2023-03-01'), [], { birthYear: 2008 }).map((i) => i.code)).toContain('under_min_age');
    // In 2024 they may already be 16: no flag.
    expect(checkGrade(bjj, rec('blue', 0, '2024-03-01'), [], { birthYear: 2008 })).toEqual([]);
    expect(checkGrade(bjj, rec('black', 0, '2026-03-01'), [], { birthYear: 2010 }).map((i) => i.code)).toContain('under_min_age');
  });

  it('flags youth belts held at 16 or older', () => {
    expect(checkGrade(bjj, rec('green', 0, '2026-03-01'), [], { birthYear: 2005 }).map((i) => i.code)).toContain('youth_belt_at_16');
    expect(checkGrade(bjj, rec('green', 0, '2024-03-01'), [], { birthYear: 2010 })).toEqual([]);
  });

  it('notes a skipped belt without flagging it', () => {
    const issues = checkGrade(bjj, rec('brown', 0, '2024-01-01'), [rec('blue', 0, '2020-01-01')]);
    expect(issues).toEqual([expect.objectContaining({ code: 'skipped_belt', severity: 'note' })]);
  });

  it('gives the time at belt and the minimum before the next one', () => {
    const o = gradeOutlook(bjj, history, at('2023-08-01'))!;
    expect(o.monthsAtBelt).toBe(12);
    expect(o.next).toEqual({ kind: 'belt', stepKey: 'brown', stripes: 0 });
    expect(o.minimumMonths).toBe(18);
    expect(o.minimumMetAt!.slice(0, 7)).toBe('2024-02');
    const black = gradeOutlook(bjj, [rec('black', 0, '2020-01-01')], at('2022-01-01'))!;
    expect(black.next).toEqual({ kind: 'mark', stepKey: 'black', stripes: 1 });
    expect(black.minimumMonths).toBe(36);
  });

  it('asks youth belt holders to move to adult belts at 16', () => {
    const now = at('2026-11-24');
    const green = currentGrade(bjj, [rec('green', 2, '2025-01-01')]);
    expect(youthTransitionDue(bjj, green, 2010, now)).toBe(true);
    expect(youthTransitionDue(bjj, green, 2012, now)).toBe(false);
    expect(offeredSteps(bjj, 1990, now).youth).toEqual([]);
    expect(offeredSteps(bjj, 2012, now).youth.length).toBe(12);
  });

  it('counts mat hours since a date with the mastery caps', () => {
    const acts = [activity('bjj', { minutes: 90, daysAgo: 10 }), activity('bjj', { minutes: 60, daysAgo: 400 })];
    const since = daysAgo(30);
    expect(matHoursSince(acts, 'bjj', since)).toBe(1.5);
  });
});
