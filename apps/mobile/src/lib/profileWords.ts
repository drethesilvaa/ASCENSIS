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
    masteryEmpty: 'Hours of practice accumulate here, per discipline. They are never lost: not with time, and not if you change sport.',
    potential: 'Potential',
    potentialHint: (n: number) => `Complete ${n} more assessment${n === 1 ? '' : 's'} to reveal your potential.`,
    body: 'What you trained',
    calendar: 'Training calendar',
    chart: 'Last 12 weeks',
    nextTrophies: 'Closest to earning',
    puzzleFriends: 'Puzzles with friends',
    report: 'Chronicles',
  };

/** Words for classes ("athlete types" in Reality): the Classes screen, its celebration and the progress log. */
export const classWords = isReality
  ? {
    title: 'Athlete types',
    subtitle: 'Your type comes from your tested results. It is earned, not picked.',
    yours: 'Your athlete type',
    none: 'No athlete type yet',
    noneBody: 'Types unlock from tested results. Do an assessment to get your first one.',
    unlocked: 'Athlete type unlocked',
    unlockedLog: (name: string) => `Athlete type unlocked: ${name}`,
    chosen: 'Your new athlete type',
    take: (name: string) => `Switch to ${name}`,
    takeFirst: (name: string) => `Choose ${name}`,
    confirmTitle: (name: string) => `Switch to ${name}?`,
    confirmBody: 'Your profile and badge will show this type. You can switch back any time to a type you have unlocked.',
    keepNote: 'A type you unlock stays yours, even if your results change later. You can switch between any you have unlocked.',
    others: 'All athlete types',
  }
  : {
    title: 'Classes',
    subtitle: 'A class is offered when your measured attributes match it. It cannot simply be picked.',
    yours: 'Your class',
    none: 'No class yet',
    noneBody: 'Classes are offered from measured attributes. Complete an assessment to be offered your first.',
    unlocked: 'Class unlocked',
    unlockedLog: (name: string) => `Class unlocked: ${name}`,
    chosen: 'Class taken up',
    take: (name: string) => `Take up ${name}`,
    takeFirst: (name: string) => `Take up ${name}`,
    confirmTitle: (name: string) => `Take up ${name}?`,
    confirmBody: 'Your profile and badge will show this class. You can return to any class you have unlocked.',
    keepNote: 'A class you hold stays yours even if your attributes change later. You can switch between any you have unlocked.',
    others: 'All classes',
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
