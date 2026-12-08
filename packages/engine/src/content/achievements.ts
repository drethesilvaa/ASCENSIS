import { PRACTICE_TIERS, SPORT_FAMILIES } from '../config/sportFamilies.js';
import { SIGNATURE_TROPHIES } from './signature.js';

/**
 * Achievement definitions and evaluation.
 *
 * Conditions are counted over lifetime facts. None of them is lost when a
 * day is missed: "active weeks" counts weeks ever trained in, and the daily
 * streak badges count the best streak ever reached, so taking time off
 * costs nothing that was earned.
 */

export type AchievementCondition =
  | { kind: 'activities_logged'; count: number }
  /** Accepted training sessions (activity types marked isTraining). */
  | { kind: 'training_sessions'; count: number }
  /** Assessments the athlete recorded directly (not derived from an activity or milestone). */
  | { kind: 'assessments_completed'; count: number }
  | { kind: 'active_weeks'; count: number }
  | { kind: 'level'; level: number }
  | { kind: 'rank_tier'; tier: number }
  | { kind: 'evolution_stage'; stage: number }
  | { kind: 'standardized_assessments'; count: number }
  | { kind: 'personal_records'; count: number }
  | { kind: 'quests_completed'; count: number }
  | { kind: 'disciplines_practised'; count: number }
  | { kind: 'mastery_hours'; hours: number }
  | { kind: 'established_attributes'; count: number }
  | { kind: 'rediscovery_started' }
  | { kind: 'guild_member' }
  /** Friends who signed up with the athlete's invite code and finished setting up. */
  | { kind: 'friends_invited'; count: number }
  | { kind: 'rivalries_completed'; count: number }
  | { kind: 'rivalries_won'; count: number }
  | { kind: 'challenges_completed'; count: number }
  /** Games played in the app that earned points (config/games.ts). */
  | { kind: 'games_completed'; count: number }
  /** Hard Sudoku solved. */
  | { kind: 'hard_sudoku_solved'; count: number }
  /** Math sprints passed. */
  | { kind: 'sprints_passed'; count: number }
  /** The longest run of days with a daily puzzle done, ever. */
  | { kind: 'best_daily_streak'; days: number }
  /** Belt and grade ladders (jiu-jitsu, judo, karate). */
  | { kind: 'belt_marks'; count: number }
  | { kind: 'belt_promotions'; count: number }
  | { kind: 'belt_mat_hours'; hours: number }
  | { kind: 'belt_verified'; count: number }
  /** Distinct days with an accepted session in a sport family (config/sportFamilies.ts). */
  | { kind: 'sport_days'; sport: string; days: number }
  /** A signature metric (content/signature.ts) at or past a value; at or under it when `lower` (a time). */
  | { kind: 'sport_metric'; metric: string; value: number; lower?: boolean }
  /** Granted explicitly (e.g. by a quest reward), never by evaluation. */
  | { kind: 'granted' };

export interface AchievementDefinition {
  key: string;
  title: string;
  description: string;
  category: 'journey' | 'craft' | 'measure' | 'fellowship' | 'legacy' | 'mind';
  xp: number;
  icon: string;
  condition: AchievementCondition;
}

export interface AchievementFacts {
  activitiesLogged: number;
  /** Optional so older callers can omit them (treated as 0). */
  trainingSessions?: number;
  assessmentsCompleted?: number;
  activeWeeks: number;
  level: number;
  rankTier: number;
  evolutionStage: number;
  standardizedAssessments: number;
  personalRecords: number;
  questsCompleted: number;
  disciplinesPractised: number;
  maxDisciplineMasteryHours: number;
  establishedAttributes: number;
  rediscoveryStarted: boolean;
  guildMember: boolean;
  /** Optional so older callers can omit it (treated as 0). */
  friendsInvited?: number;
  rivalriesCompleted: number;
  rivalriesWon: number;
  challengesCompleted: number;
  /** Optional so callers from before the games can omit them (treated as 0). */
  gamesCompleted?: number;
  hardSudokuSolved?: number;
  sprintsPassed?: number;
  bestDailyStreak?: number;
  /** Entries on a belt ladder that carry a stripe, degree or dan. */
  beltMarks?: number;
  /** Promotions to a new belt seen in the timeline (the first belt recorded is not one). */
  beltPromotions?: number;
  /** Most credited hours in a discipline since the current belt was awarded. */
  matHoursAtBelt?: number;
  /** Belt entries verified by a coach or staff. */
  verifiedBelts?: number;
  /** Days practised per sport family. Optional so older callers can omit it. */
  sportDays?: Record<string, number>;
  /** Signature metrics (content/signature.ts `signatureMetrics`). Optional so older callers can omit it. */
  sportMetrics?: Partial<Record<string, number>>;
}

/** The practice ladder: four trophies per sport family, no XP (a trophy never stands in for training). */
export const PRACTICE_ACHIEVEMENTS: readonly AchievementDefinition[] = SPORT_FAMILIES.flatMap((f) =>
  PRACTICE_TIERS.map((t): AchievementDefinition => ({
    key: `practice_${f.key}_${t.tier}`,
    title: `${f.name} ${t.label}`,
    description: `Practised ${f.name.toLowerCase()} on ${t.days} different days.`,
    category: 'craft',
    xp: 0,
    icon: 'medal',
    condition: { kind: 'sport_days', sport: f.key, days: t.days },
  })),
);

/** Signature sport trophies (content/signature.ts), no XP. */
export const SIGNATURE_ACHIEVEMENTS: readonly AchievementDefinition[] = SIGNATURE_TROPHIES.map((t) => ({
  key: t.key,
  title: t.title,
  description: t.description,
  category: 'craft',
  xp: 0,
  icon: 'medal',
  condition: { kind: 'sport_metric', metric: t.metric, value: t.value, ...(t.lower ? { lower: true } : {}) },
}));

const CORE_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  { key: 'first_step', title: 'The First Step', description: 'Logged your first activity.', category: 'journey', xp: 0, icon: 'footprint', condition: { kind: 'activities_logged', count: 1 } },
  { key: 'first_measure', title: 'First Measure', description: 'Completed your first assessment.', category: 'measure', xp: 0, icon: 'ruler', condition: { kind: 'assessments_completed', count: 1 } },
  { key: 'fifty_ascents', title: 'Fifty Ascents', description: 'Completed fifty training sessions.', category: 'journey', xp: 0, icon: 'mountain', condition: { kind: 'training_sessions', count: 50 } },
  { key: 'four_weeks', title: 'Moon on the Mountain', description: 'Trained in four different weeks.', category: 'journey', xp: 80, icon: 'moon', condition: { kind: 'active_weeks', count: 4 } },
  { key: 'twelve_weeks', title: 'A Season on the Wall', description: 'Trained in twelve different weeks.', category: 'journey', xp: 200, icon: 'leaf', condition: { kind: 'active_weeks', count: 12 } },
  { key: 'fifty_two_weeks', title: 'The Turning Year', description: 'Trained in fifty-two different weeks.', category: 'legacy', xp: 600, icon: 'sun', condition: { kind: 'active_weeks', count: 52 } },
  { key: 'level_10', title: 'Tenfold', description: 'Reached level 10.', category: 'journey', xp: 100, icon: 'star', condition: { kind: 'level', level: 10 } },
  { key: 'level_25', title: 'Quarter Stair', description: 'Reached level 25.', category: 'journey', xp: 250, icon: 'star', condition: { kind: 'level', level: 25 } },
  { key: 'rank_wayfarer', title: 'Out of the Valley', description: 'Earned the rank of Wayfarer.', category: 'journey', xp: 100, icon: 'crest', condition: { kind: 'rank_tier', tier: 3 } },
  { key: 'rank_cragsworn', title: 'Hand on the Stone', description: 'Earned the rank of Cragsworn.', category: 'journey', xp: 250, icon: 'crest', condition: { kind: 'rank_tier', tier: 5 } },
  { key: 'rank_highwarden', title: 'Keeper of the Upper Paths', description: 'Earned the rank of Highwarden.', category: 'legacy', xp: 500, icon: 'crest', condition: { kind: 'rank_tier', tier: 7 } },
  { key: 'wakened', title: 'First Light', description: 'Your Lume woke: you became Wakened.', category: 'journey', xp: 150, icon: 'flame', condition: { kind: 'evolution_stage', stage: 1 } },
  { key: 'attuned', title: 'Attuned', description: 'Took an Attuned form.', category: 'craft', xp: 300, icon: 'flame', condition: { kind: 'evolution_stage', stage: 2 } },
  { key: 'exalted', title: 'Exalted', description: 'Took an Exalted form.', category: 'legacy', xp: 600, icon: 'flame', condition: { kind: 'evolution_stage', stage: 3 } },
  { key: 'three_measures', title: 'Shown, Not Claimed', description: 'Three standardized tests on record.', category: 'measure', xp: 120, icon: 'ruler', condition: { kind: 'standardized_assessments', count: 3 } },
  { key: 'eight_measures', title: 'The Full Ledger', description: 'Eight standardized tests on record.', category: 'measure', xp: 300, icon: 'ruler', condition: { kind: 'standardized_assessments', count: 8 } },
  { key: 'established_three', title: 'On Firm Ground', description: 'Three attributes at established confidence.', category: 'measure', xp: 200, icon: 'anchor', condition: { kind: 'established_attributes', count: 3 } },
  { key: 'first_record', title: 'A Line Crossed', description: 'Set a personal record.', category: 'craft', xp: 50, icon: 'bolt', condition: { kind: 'personal_records', count: 1 } },
  { key: 'ten_records', title: 'Ten Lines Crossed', description: 'Set ten personal records.', category: 'craft', xp: 250, icon: 'bolt', condition: { kind: 'personal_records', count: 10 } },
  { key: 'ten_quests', title: 'Errand Runner', description: 'Completed ten quests.', category: 'journey', xp: 100, icon: 'scroll', condition: { kind: 'quests_completed', count: 10 } },
  { key: 'hundred_quests', title: 'Hand of the Concord', description: 'Completed one hundred quests.', category: 'legacy', xp: 500, icon: 'scroll', condition: { kind: 'quests_completed', count: 100 } },
  { key: 'two_paths', title: 'Two Roads', description: 'Practised two different disciplines.', category: 'craft', xp: 100, icon: 'fork', condition: { kind: 'disciplines_practised', count: 2 } },
  { key: 'adept', title: 'Adept', description: 'One hundred hours of mastery in a single discipline.', category: 'craft', xp: 300, icon: 'book', condition: { kind: 'mastery_hours', hours: 100 } },
  { key: 'veteran', title: 'Veteran', description: 'Four hundred hours of mastery in a single discipline.', category: 'legacy', xp: 600, icon: 'book', condition: { kind: 'mastery_hours', hours: 400 } },
  { key: 'rekindled', title: 'Rekindled', description: 'Returned to a discipline you had set down.', category: 'legacy', xp: 150, icon: 'ember', condition: { kind: 'rediscovery_started' } },
  { key: 'banner', title: 'Under a Banner', description: 'Joined a guild.', category: 'fellowship', xp: 60, icon: 'banner', condition: { kind: 'guild_member' } },
  // Recruiting: counted when the friend has signed up with the athlete's code and finished setup. No XP: an invite never stands in for training.
  { key: 'first_recruit', title: 'One More at the Fire', description: 'A friend you invited finished setting up.', category: 'fellowship', xp: 0, icon: 'flag', condition: { kind: 'friends_invited', count: 1 } },
  { key: 'three_recruits', title: 'A Small Company', description: 'Three friends you invited finished setting up.', category: 'fellowship', xp: 0, icon: 'banner', condition: { kind: 'friends_invited', count: 3 } },
  { key: 'ten_recruits', title: 'The Gathering', description: 'Ten friends you invited finished setting up.', category: 'fellowship', xp: 0, icon: 'crest', condition: { kind: 'friends_invited', count: 10 } },
  { key: 'first_rivalry', title: 'A Worthy Rival', description: 'Saw a rivalry through to its end.', category: 'fellowship', xp: 120, icon: 'swords', condition: { kind: 'rivalries_completed', count: 1 } },
  { key: 'rivalry_victor', title: 'By a Clear Margin', description: 'Won a rivalry.', category: 'fellowship', xp: 150, icon: 'swords', condition: { kind: 'rivalries_won', count: 1 } },
  { key: 'five_rivalries', title: 'Sharpened on Others', description: 'Completed five rivalries.', category: 'fellowship', xp: 300, icon: 'swords', condition: { kind: 'rivalries_completed', count: 5 } },
  { key: 'first_challenge', title: 'Challenge Met', description: 'Completed a challenge.', category: 'fellowship', xp: 100, icon: 'flag', condition: { kind: 'challenges_completed', count: 1 } },
  // Mind: games played in the app. Small XP, like the games themselves: they never stand in for training.
  { key: 'streak_3', title: 'Kindled', description: 'Did a daily puzzle three days in a row.', category: 'mind', xp: 20, icon: 'flame', condition: { kind: 'best_daily_streak', days: 3 } },
  { key: 'streak_7', title: 'Seven Dawns', description: 'Did a daily puzzle seven days in a row.', category: 'mind', xp: 40, icon: 'flame', condition: { kind: 'best_daily_streak', days: 7 } },
  { key: 'streak_30', title: 'The Unbroken Month', description: 'Did a daily puzzle thirty days in a row.', category: 'mind', xp: 100, icon: 'flame', condition: { kind: 'best_daily_streak', days: 30 } },
  { key: 'streak_100', title: 'Hundredfold Flame', description: 'Did a daily puzzle one hundred days in a row.', category: 'mind', xp: 250, icon: 'flame', condition: { kind: 'best_daily_streak', days: 100 } },
  { key: 'first_solve', title: 'First Solve', description: 'Completed your first game.', category: 'mind', xp: 10, icon: 'sparkle', condition: { kind: 'games_completed', count: 1 } },
  { key: 'games_25', title: 'Puzzle Adept', description: 'Completed twenty-five games.', category: 'mind', xp: 40, icon: 'sparkle', condition: { kind: 'games_completed', count: 25 } },
  { key: 'games_100', title: 'The Seeing Grid', description: 'Completed one hundred games.', category: 'mind', xp: 100, icon: 'eye', condition: { kind: 'games_completed', count: 100 } },
  { key: 'games_500', title: 'Crowned Mind', description: 'Completed five hundred games.', category: 'mind', xp: 250, icon: 'eye', condition: { kind: 'games_completed', count: 500 } },
  { key: 'hard_logic', title: 'Hard Logic', description: 'Solved ten Hard Sudoku.', category: 'mind', xp: 60, icon: 'crest', condition: { kind: 'hard_sudoku_solved', count: 10 } },
  // Belts: recorded by the athlete or their coach. XP only; a belt never feeds a physical attribute.
  { key: 'first_stripe', title: 'Tape on the Bar', description: 'Recorded a stripe or degree on your belt.', category: 'craft', xp: 40, icon: 'crest', condition: { kind: 'belt_marks', count: 1 } },
  { key: 'belt_promotion', title: 'A New Colour', description: 'Recorded a promotion to a new belt.', category: 'craft', xp: 120, icon: 'crest', condition: { kind: 'belt_promotions', count: 1 } },
  { key: 'belt_hundred_hours', title: 'A Hundred Hours in This Belt', description: 'Trained one hundred hours since your last promotion.', category: 'craft', xp: 200, icon: 'book', condition: { kind: 'belt_mat_hours', hours: 100 } },
  { key: 'belt_verified', title: 'Tied by Your Coach', description: 'A coach confirmed your belt.', category: 'fellowship', xp: 80, icon: 'check', condition: { kind: 'belt_verified', count: 1 } },
  { key: 'quick_reckoner', title: 'Quick Reckoner', description: 'Passed twenty-five math sprints.', category: 'mind', xp: 60, icon: 'bolt', condition: { kind: 'sprints_passed', count: 25 } },
];

/** The recruiting trophies, lowest first. The highest one earned sets the tier of the recruiter badge (1 bronze, 2 silver, 3 gold). */
export const RECRUITER_TROPHIES: readonly string[] = ['first_recruit', 'three_recruits', 'ten_recruits'];

/** 0 when none is earned; otherwise 1 to 3. */
export function recruiterTier(unlockedKeys: Iterable<string>): number {
  const have = new Set(unlockedKeys);
  return RECRUITER_TROPHIES.reduce((tier, key, i) => (have.has(key) ? i + 1 : tier), 0);
}

export const DEFAULT_ACHIEVEMENTS: readonly AchievementDefinition[] = [...CORE_ACHIEVEMENTS, ...PRACTICE_ACHIEVEMENTS, ...SIGNATURE_ACHIEVEMENTS];

export function conditionMet(condition: AchievementCondition, f: AchievementFacts): boolean {
  switch (condition.kind) {
    case 'activities_logged': return f.activitiesLogged >= condition.count;
    case 'training_sessions': return (f.trainingSessions ?? 0) >= condition.count;
    case 'assessments_completed': return (f.assessmentsCompleted ?? 0) >= condition.count;
    case 'active_weeks': return f.activeWeeks >= condition.count;
    case 'level': return f.level >= condition.level;
    case 'rank_tier': return f.rankTier >= condition.tier;
    case 'evolution_stage': return f.evolutionStage >= condition.stage;
    case 'standardized_assessments': return f.standardizedAssessments >= condition.count;
    case 'personal_records': return f.personalRecords >= condition.count;
    case 'quests_completed': return f.questsCompleted >= condition.count;
    case 'disciplines_practised': return f.disciplinesPractised >= condition.count;
    case 'mastery_hours': return f.maxDisciplineMasteryHours >= condition.hours;
    case 'belt_marks': return (f.beltMarks ?? 0) >= condition.count;
    case 'belt_promotions': return (f.beltPromotions ?? 0) >= condition.count;
    case 'belt_mat_hours': return (f.matHoursAtBelt ?? 0) >= condition.hours;
    case 'belt_verified': return (f.verifiedBelts ?? 0) >= condition.count;
    case 'established_attributes': return f.establishedAttributes >= condition.count;
    case 'rediscovery_started': return f.rediscoveryStarted;
    case 'guild_member': return f.guildMember;
    case 'friends_invited': return (f.friendsInvited ?? 0) >= condition.count;
    case 'rivalries_completed': return f.rivalriesCompleted >= condition.count;
    case 'rivalries_won': return f.rivalriesWon >= condition.count;
    case 'challenges_completed': return f.challengesCompleted >= condition.count;
    case 'games_completed': return (f.gamesCompleted ?? 0) >= condition.count;
    case 'hard_sudoku_solved': return (f.hardSudokuSolved ?? 0) >= condition.count;
    case 'sprints_passed': return (f.sprintsPassed ?? 0) >= condition.count;
    case 'best_daily_streak': return (f.bestDailyStreak ?? 0) >= condition.days;
    case 'sport_days': return (f.sportDays?.[condition.sport] ?? 0) >= condition.days;
    case 'sport_metric': {
      const v = f.sportMetrics?.[condition.metric];
      if (v === undefined) return false;
      return condition.lower ? v > 0 && v < condition.value : v >= condition.value;
    }
    case 'granted': return false;
  }
}

/** Keys of achievements whose condition is met and that are not unlocked yet. */
export function newlyUnlocked(
  definitions: readonly Pick<AchievementDefinition, 'key' | 'condition'>[],
  facts: AchievementFacts,
  alreadyUnlocked: ReadonlySet<string>,
): string[] {
  return definitions.filter((d) => !alreadyUnlocked.has(d.key) && conditionMet(d.condition, facts)).map((d) => d.key);
}

/**
 * Conditions that can fall without the athlete deleting or changing anything,
 * so a trophy earned on them stays earned:
 * - established attributes: confidence fades with time off (rank does not:
 *   it rests on peak power, which falls only when its evidence is removed);
 * - hours at the current belt: a real promotion resets them;
 * - guild membership: leaving a guild does not undo having joined one;
 * - friends invited: a friend who later deletes their account does not undo having brought them;
 * - rediscovery: a bonus window that ends by itself;
 * - granted: given by a quest reward, never by evaluation.
 * Every other condition rests on records the athlete can delete or edit
 * (activities, assessments, belts, records, XP, the rank they built), so when it stops being met
 * the trophy was earned on something that is no longer there, and it goes.
 */
const KEPT_KINDS: ReadonlySet<AchievementCondition['kind']> = new Set(['established_attributes', 'belt_mat_hours', 'guild_member', 'friends_invited', 'rediscovery_started', 'granted']);

/** Unlocked achievements to take back: conditions no longer met, outside KEPT_KINDS. */
export function noLongerEarned(
  definitions: readonly Pick<AchievementDefinition, 'key' | 'condition'>[],
  facts: AchievementFacts,
  unlocked: ReadonlySet<string>,
): string[] {
  return definitions.filter((d) => unlocked.has(d.key) && !KEPT_KINDS.has(d.condition.kind) && !conditionMet(d.condition, facts)).map((d) => d.key);
}

/**
 * How far an athlete is towards an achievement: `current` of `target`, or
 * null for conditions that are not a count (granted, yes/no ones). Used to
 * show the trophies closest to being earned.
 */
export function conditionProgress(condition: AchievementCondition, f: AchievementFacts): { current: number; target: number } | null {
  const of = (current: number | undefined, target: number) => ({ current: Math.min(target, Math.max(0, current ?? 0)), target });
  switch (condition.kind) {
    case 'activities_logged': return of(f.activitiesLogged, condition.count);
    case 'training_sessions': return of(f.trainingSessions, condition.count);
    case 'assessments_completed': return of(f.assessmentsCompleted, condition.count);
    case 'active_weeks': return of(f.activeWeeks, condition.count);
    case 'level': return of(f.level, condition.level);
    case 'rank_tier': return of(f.rankTier, condition.tier);
    case 'evolution_stage': return of(f.evolutionStage, condition.stage);
    case 'standardized_assessments': return of(f.standardizedAssessments, condition.count);
    case 'personal_records': return of(f.personalRecords, condition.count);
    case 'quests_completed': return of(f.questsCompleted, condition.count);
    case 'disciplines_practised': return of(f.disciplinesPractised, condition.count);
    case 'mastery_hours': return of(Math.floor(f.maxDisciplineMasteryHours), condition.hours);
    case 'established_attributes': return of(f.establishedAttributes, condition.count);
    case 'friends_invited': return of(f.friendsInvited, condition.count);
    case 'rivalries_completed': return of(f.rivalriesCompleted, condition.count);
    case 'rivalries_won': return of(f.rivalriesWon, condition.count);
    case 'challenges_completed': return of(f.challengesCompleted, condition.count);
    case 'games_completed': return of(f.gamesCompleted, condition.count);
    case 'hard_sudoku_solved': return of(f.hardSudokuSolved, condition.count);
    case 'sprints_passed': return of(f.sprintsPassed, condition.count);
    case 'best_daily_streak': return of(f.bestDailyStreak, condition.days);
    case 'sport_days': return of(f.sportDays?.[condition.sport], condition.days);
    // Times are not a count to fill; distances and loads show whole units.
    case 'sport_metric': return condition.lower ? null : of(Math.floor(f.sportMetrics?.[condition.metric] ?? 0), condition.value);
    default: return null;
  }
}
