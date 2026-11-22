import { MASTERY_TIERS } from '@ascensis/engine';
import { isReality } from '@/edition';

/**
 * Words the Profile tab uses. Reality speaks plainly; the fantasy edition
 * keeps its own terms. Keys stay the same in both.
 */
export const profileWords = isReality
  ? {
    progress: 'My progress',
    journey: 'Your journey',
    classLabel: 'Athlete type',
    noClass: 'No athlete type yet',
    mastery: 'Practice hours',
    masteryEmpty: 'Hours of practice add up here, per sport. They are never lost, not with time and not if you change sport.',
    potential: 'Potential',
    potentialHint: (n: number) => `Do ${n} more assessment${n === 1 ? '' : 's'} to see your potential.`,
    body: 'What you trained',
    calendar: 'Training calendar',
    chart: 'Last 12 weeks',
    nextTrophies: 'Closest to earning',
    puzzleFriends: 'Puzzles with friends',
    report: 'Reviews',
  }
  : {
    progress: 'The ascent',
    journey: 'Path',
    classLabel: 'Class',
    noClass: 'No class yet',
    mastery: 'Mastery',
    masteryEmpty: 'Hours of practice accumulate here, per discipline. They are never lost — not with time, and not if you change sport.',
    potential: 'Potential',
    potentialHint: (n: number) => `Complete ${n} more assessment${n === 1 ? '' : 's'} to reveal your potential.`,
    body: 'What you trained',
    calendar: 'Training calendar',
    chart: 'Last 12 weeks',
    nextTrophies: 'Closest to earning',
    puzzleFriends: 'Puzzles with friends',
    report: 'Chronicles',
  };

const REALITY_TIERS: Record<string, string> = {
  Untested: 'Not started',
  Novice: 'Beginner',
  Initiate: 'Regular',
  Adept: 'Experienced',
  Veteran: 'Seasoned',
  Master: 'Expert',
  Grandmaster: 'Lifelong',
};

export const tierName = (name: string): string => (isReality ? REALITY_TIERS[name] ?? name : name);

/** The next mastery tier above these hours, or null at the top. */
export function nextTier(hours: number): { name: string; minHours: number; from: number } | null {
  let from = 0;
  for (const t of MASTERY_TIERS) {
    if (hours < t.minHours) return { name: tierName(t.name), minHours: t.minHours, from };
    from = t.minHours;
  }
  return null;
}
