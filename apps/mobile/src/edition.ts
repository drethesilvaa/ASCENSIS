import { setEdition, type Edition } from '@ascensis/engine';
import Constants from 'expo-constants';

/**
 * Which product this build is: chosen by APP_VARIANT when the app is
 * configured (see app.config.ts) and fixed for the life of the build.
 * Imported first by the root layout so every name is in the right edition
 * before anything renders.
 */
export const edition: Edition = setEdition((Constants.expoConfig?.extra as { edition?: string } | undefined)?.edition);
export const isReality = edition === 'reality';

type Copy = {
  welcomeTagline: string;
  welcomeBody: string;
  welcomeAction: string;
  introEyebrow: string;
  introTitle: string;
  introParagraphs: string[];
  introAction: string;
  createSubtitle: string;
  createAction: string;
  realmTab: string;
  realmTitle: string;
  realmSubtitle: string;
  realmScope: string;
  inTheRealm: string;
  guildsOfTheRealm: string;
  challengesSubtitle: string;
  heroesTitle: string;
  heroesSubtitle: string;
  heroesTile: string;
  heroesSearchLabel: string;
  codexTile: string;
  codexDetail: string;
  evolutionTitle: string;
  evolutionSubtitle: string;
  stages: string[];
  evolutionAwaits: string;
  evolve: string;
  reattune: string;
  becomeAction: (name: string) => string;
  reattuneAction: (name: string) => string;
  becomeConfirm: (to: string, from: string) => string;
  reattuneConfirm: (to: string, from: string, days: number) => string;
  reattunedTag: string;
  evolvedEyebrow: string;
  reattunedEyebrow: string;
  evolutionAvailableEyebrow: string;
  evolutionAvailableBody: string;
  rekindleEyebrow: string;
  rekindleBody: string;
  levelUpBody: string;
  milestoneNotice: string;
  historyEvolved: string;
  questsTab: string;
  questsSubtitle: string;
  questsEmpty: string;
  /** One quest, and several, in this edition's words. */
  questWord: string;
  questsWord: string;
  /** What a guild does together, in this edition's words. */
  guildQuestsBody: string;
  characterTab: string;
};

const FANTASY: Copy = {
  welcomeTagline: 'The real world is the climb',
  welcomeBody: 'Every run, every lift, every honest night of sleep wakes the Lume a little further. Your training is the story. You are the one it is about.',
  welcomeAction: 'Begin your Ascent',
  introEyebrow: 'Chapter I',
  introTitle: 'The Foot of the Spire',
  introParagraphs: [
    'You arrive in the valley town of Vael the way everyone does: on your own feet, with nothing proven.',
    'Above the rooftops stands the Spire. Long ago a light fell on its summit and ran down into the world like meltwater. They call it the Lume. It is in the rivers, in the stone, and — asleep — in you.',
    'A Warden hands you a blank ledger. “We do not write what climbers tell us. We write what they show us. Start whenever you like.”',
  ],
  introAction: 'Open the ledger',
  createSubtitle: 'Everyone begins human. What you become is up to your training.',
  createAction: 'Enter Ilvaren',
  realmTab: 'Realm',
  realmTitle: 'The Realm',
  realmSubtitle: 'Ilvaren is full of other climbers. Travel with some. Test yourself against others.',
  realmScope: 'Realm',
  inTheRealm: 'in the realm',
  guildsOfTheRealm: 'Guilds of the realm',
  challengesSubtitle: 'Set a goal for yourself, your friends or your guild — or join one open to the whole realm.',
  heroesTitle: 'Heroes of Ilvaren',
  heroesSubtitle: 'Legends of the Ascent. Measure your attributes against theirs.',
  heroesTile: 'Six legends to measure yourself against, attribute by attribute.',
  heroesSearchLabel: 'Search heroes',
  codexTile: 'Codex',
  codexDetail: 'The story so far, and what is known of the Lume.',
  evolutionTitle: 'Evolution',
  evolutionSubtitle: 'Forms are expressions of how you have trained. None is stronger than another, and no choice is final.',
  stages: ['Human', 'Wakened', 'Attuned forms', 'Exalted forms'],
  evolutionAwaits: 'An evolution awaits',
  evolve: 'Evolve',
  reattune: 'Re-attune',
  becomeAction: (name) => `Become ${name}`,
  reattuneAction: (name) => `Re-attune to ${name}`,
  becomeConfirm: (to, from) => `Become ${to}? Your time as ${from} stays in your history.`,
  reattuneConfirm: (to, from, days) => `Re-attune to ${to}? Your ${from} form stays in your history. You can re-attune again in ${days} days.`,
  reattunedTag: ' (re-attuned)',
  evolvedEyebrow: 'Evolution',
  reattunedEyebrow: 'Re-attuned',
  evolutionAvailableEyebrow: 'A door opens',
  evolutionAvailableBody: 'Your Lume is ready to take a new form.',
  rekindleEyebrow: 'Rekindling',
  rekindleBody: 'The path remembers your feet. Your history stands, and XP comes a little easier for four weeks.',
  levelUpBody: 'The climb continues.',
  milestoneNotice: 'Rank earned, evolution available.',
  historyEvolved: 'Evolution',
  questsTab: 'Quests',
  questsSubtitle: 'Small, honest errands. Do what suits today.',
  questsEmpty: 'New quests arrive with the next day, week or month.',
  questWord: 'quest',
  questsWord: 'quests',
  guildQuestsBody: 'Guilds take on weekly quests together.',
  characterTab: 'Character',
};

const REALITY: Copy = {
  welcomeTagline: 'Your training, measured',
  welcomeBody: 'Every run, every lift, every good night of sleep moves your profile forward. Real training, real tests, real progress.',
  welcomeAction: 'Get started',
  introEyebrow: 'Welcome',
  introTitle: 'Day One',
  introParagraphs: [
    'Ascensis turns your real training into an athlete profile you can measure and improve.',
    'Everything starts empty. We do not score what you say you can do. We score what you log and what you test.',
    'Log a workout, a run or last night’s sleep, and your profile starts to move.',
  ],
  introAction: 'Set up my profile',
  createSubtitle: 'Everyone starts as an everyday athlete. What you become is up to your training.',
  createAction: 'Start training',
  realmTab: 'Social',
  realmTitle: 'Community',
  realmSubtitle: 'Train with friends and guilds. Compete in rivalries and challenges.',
  realmScope: 'Global',
  inTheRealm: 'worldwide',
  guildsOfTheRealm: 'All guilds',
  challengesSubtitle: 'Set a goal for yourself, your friends or your guild — or join one open to everyone.',
  heroesTitle: 'Elite benchmarks',
  heroesSubtitle: 'Archetypes of elite athletes. Compare your attributes with theirs.',
  heroesTile: 'Six elite archetypes to compare yourself with, attribute by attribute.',
  heroesSearchLabel: 'Search benchmarks',
  codexTile: 'Guides',
  codexDetail: 'How Ascensis measures you, and how to progress.',
  evolutionTitle: 'Athlete profile',
  evolutionSubtitle: 'Your profile describes how you train. None is better than another, and you can switch when you qualify for another.',
  stages: ['Everyday', 'Trained', 'Athlete profiles', 'Top profiles'],
  evolutionAwaits: 'A new profile is available',
  evolve: 'Confirm',
  reattune: 'Switch',
  becomeAction: (name) => `Become a ${name}`,
  reattuneAction: (name) => `Switch to ${name}`,
  becomeConfirm: (to, from) => `Become a ${to}? Your time as ${from} stays in your history.`,
  reattuneConfirm: (to, from, days) => `Switch to ${to}? Your ${from} profile stays in your history. You can switch again in ${days} days.`,
  reattunedTag: ' (switched)',
  evolvedEyebrow: 'New profile',
  reattunedEyebrow: 'Profile switched',
  evolutionAvailableEyebrow: 'You qualify',
  evolutionAvailableBody: 'Your results qualify you for a new athlete profile.',
  rekindleEyebrow: 'Comeback',
  rekindleBody: 'Welcome back. Your history stands, and XP comes a little easier for four weeks.',
  levelUpBody: 'Keep going.',
  milestoneNotice: 'Rank earned, new athlete profile available.',
  historyEvolved: 'Profile change',
  questsTab: 'Goals',
  questsSubtitle: 'Small goals for the day and the week. Do what suits today.',
  questsEmpty: 'New goals arrive with the next day, week or month.',
  questWord: 'goal',
  questsWord: 'goals',
  guildQuestsBody: 'Guilds take on weekly goals together.',
  characterTab: 'Profile',
};

export const copy: Copy = isReality ? REALITY : FANTASY;
