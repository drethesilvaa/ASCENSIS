import { Platform } from 'react-native';
import type { IconName } from '@/components/ui';
import { copy, isReality } from '@/edition';

/**
 * Everything the app explains about itself, in the order it reads. The introduction
 * (Tutorial.tsx) shows the short version; Settings → Help → How Ascensis works shows all of this.
 */
export type GuideTopic = {
  /** Short section name shown above the title, so the tour reads in chapters. */
  chapter: string;
  icon: IconName;
  title: string;
  body: string;
  /** Up to three short details. Keep each to one line of meaning. */
  points?: string[];
};

export const GUIDE_TOPICS: GuideTopic[] = [
  // ── Basics ──
  {
    chapter: 'Basics',
    icon: 'mountain',
    title: isReality ? 'Welcome to Ascensis' : 'Welcome, climber',
    body: isReality
      ? 'Ascensis turns your real training into an athlete profile you can measure and improve.'
      : 'Ascensis turns your real training into a character that grows with you.',
    points: [
      'Everything starts empty.',
      'You get credit for what you log and test, not for what you say you can do.',
    ],
  },
  {
    chapter: 'Basics',
    icon: 'plus',
    title: 'The + button',
    body: 'The round button in the middle of the bottom bar. It is how you add anything.',
    points: [
      'Log: record something you already did.',
      'Start live: time an activity while you do it.',
      'While a live activity runs, the button turns gold. Tap it to go back.',
    ],
  },
  {
    chapter: 'Basics',
    icon: 'check',
    title: 'What you can log',
    body: 'Activities are grouped in three lists, with a search at the top.',
    points: [
      'Training: runs, lifts, rides, swims and more.',
      'Sports: the games and disciplines you play.',
      'Rest and fuel: sleep, meals, water, recovery and daily habits.',
    ],
  },
  {
    chapter: 'Basics',
    icon: 'heart',
    title: 'Connect your health app',
    body: 'Let your watch do the logging: Settings → Health data.',
    points: [
      // Each phone hears only about its own health app.
      Platform.select({ ios: 'Works with Apple Health.', android: 'Works with Health Connect.', default: 'Works with Apple Health and Health Connect.' }),
      'A workout you also logged by hand is never counted twice.',
      'Imported data counts for more than a typed estimate, and less than a test.',
    ],
  },

  // ── Your numbers ──
  {
    chapter: 'Your numbers',
    icon: 'home',
    title: 'Home',
    body: 'Your main numbers at a glance.',
    points: [
      'Overall power and rank, at the top.',
      'Level and XP, and the XP you earned this week.',
      'Tap the bell for notifications and the gear for Settings.',
    ],
  },
  {
    chapter: 'Your numbers',
    icon: 'bolt',
    title: 'Overall power',
    body: 'One number that blends Physical, Specialization and Lifestyle.',
    points: [
      'Training more only counts when it shows up in results or steady habits.',
      'Tap the power card to see exactly how it is calculated.',
      'Potential shows where you are heading if your recent trend holds.',
    ],
  },
  {
    chapter: 'Your numbers',
    icon: 'star',
    title: 'Confidence',
    body: 'The label next to your power tells you how sure Ascensis is about it.',
    points: [
      'Not assessed → Provisional → Developing → Established.',
      'Repeat a test and its result becomes established.',
      'Character → Why my numbers changed explains every change.',
    ],
  },
  {
    chapter: 'Your numbers',
    icon: 'flame',
    title: 'Level and XP',
    body: 'Every activity you log earns XP. XP raises your level.',
    points: [
      'Your weekly chart on Home shows the XP you earned each day.',
      'Rest days are part of training. You lose nothing by taking one.',
      `Mind games, such as Sudoku, build Focus and earn a little XP. Today’s puzzles are on the ${copy.realmTab} tab, with your streak.`,
    ],
  },

  // ── Progress ──
  {
    chapter: 'Progress',
    icon: 'scroll',
    title: 'Quests',
    body: 'Small goals that change every day, week and month.',
    points: [
      'Finish one, then tap Claim to collect its XP.',
      'Milestones are long-term goals.',
      'Events and shared goals appear here too.',
    ],
  },
  {
    chapter: 'Progress',
    icon: 'ruler',
    title: 'Assessments',
    body: 'Standard tests that measure your attributes precisely: Character → Assessments.',
    points: [
      'A test counts for more than a normal log.',
      'Retake a test from time to time to keep your numbers up to date.',
      'Your best results are saved in Personal records.',
    ],
  },
  {
    chapter: 'Progress',
    icon: 'sword',
    title: isReality ? 'Classes and athlete profile' : 'Classes and evolution',
    body: 'Both are on the Character tab. Both come from how you train.',
    points: [
      'A class is offered when your measured attributes match it. You cannot simply pick one.',
      isReality
        ? 'Your athlete profile describes how you train. You can switch when you qualify for another.'
        : 'Evolution changes your form. No form is stronger than another, and no choice is final.',
    ],
  },

  // ── Together ──
  {
    chapter: 'Together',
    icon: 'banner',
    title: copy.realmTab,
    body: isReality ? 'Train with others, or compete with them.' : 'Climb with others, or test yourself against them.',
    points: [
      'Friends and guilds train together. Rivalries and leaderboards let you compete, only within your own bracket.',
      'Organisations: shared challenges for your club, team or school. Members see only group totals.',
      'Coaching: a coach, once verified by staff, confirms your competition results. They see your training only if you share it.',
    ],
  },

  // ── Finish ──
  {
    chapter: 'Good to know',
    icon: 'info',
    title: 'Take a break, come back',
    body: 'Two last things.',
    points: [
      'Need time off? Settings → Training preferences → Pause. Your results keep their confidence, and no one else can see that you are paused.',
      'To see the introduction again: Settings → Help → App introduction.',
    ],
  },
];
