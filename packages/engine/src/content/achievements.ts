/**
 * Achievement definitions and evaluation.
 *
 * Conditions are counted over lifetime facts. None of them is a streak that
 * breaks when a day is missed: "active weeks" counts weeks ever trained in,
 * so taking time off costs nothing.
 */

export type AchievementCondition =
  | { kind: 'activities_logged'; count: number }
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
  | { kind: 'rivalries_completed'; count: number }
  | { kind: 'rivalries_won'; count: number }
  | { kind: 'challenges_completed'; count: number }
  /** Granted explicitly (e.g. by a quest reward), never by evaluation. */
  | { kind: 'granted' };

export interface AchievementDefinition {
  key: string;
  title: string;
  description: string;
  category: 'journey' | 'craft' | 'measure' | 'fellowship' | 'legacy';
  xp: number;
  icon: string;
  condition: AchievementCondition;
}

export interface AchievementFacts {
  activitiesLogged: number;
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
  rivalriesCompleted: number;
  rivalriesWon: number;
  challengesCompleted: number;
}

export const DEFAULT_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  { key: 'first_step', title: 'The First Step', description: 'Logged your first activity.', category: 'journey', xp: 0, icon: 'footprint', condition: { kind: 'granted' } },
  { key: 'first_measure', title: 'First Measure', description: 'Completed your first assessment.', category: 'measure', xp: 0, icon: 'ruler', condition: { kind: 'granted' } },
  { key: 'fifty_ascents', title: 'Fifty Ascents', description: 'Completed fifty training sessions.', category: 'journey', xp: 0, icon: 'mountain', condition: { kind: 'granted' } },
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
  { key: 'first_rivalry', title: 'A Worthy Rival', description: 'Saw a rivalry through to its end.', category: 'fellowship', xp: 120, icon: 'swords', condition: { kind: 'rivalries_completed', count: 1 } },
  { key: 'rivalry_victor', title: 'By a Clear Margin', description: 'Won a rivalry.', category: 'fellowship', xp: 150, icon: 'swords', condition: { kind: 'rivalries_won', count: 1 } },
  { key: 'five_rivalries', title: 'Sharpened on Others', description: 'Completed five rivalries.', category: 'fellowship', xp: 300, icon: 'swords', condition: { kind: 'rivalries_completed', count: 5 } },
  { key: 'first_challenge', title: 'Challenge Met', description: 'Completed a challenge.', category: 'fellowship', xp: 100, icon: 'flag', condition: { kind: 'challenges_completed', count: 1 } },
];

export function conditionMet(condition: AchievementCondition, f: AchievementFacts): boolean {
  switch (condition.kind) {
    case 'activities_logged': return f.activitiesLogged >= condition.count;
    case 'active_weeks': return f.activeWeeks >= condition.count;
    case 'level': return f.level >= condition.level;
    case 'rank_tier': return f.rankTier >= condition.tier;
    case 'evolution_stage': return f.evolutionStage >= condition.stage;
    case 'standardized_assessments': return f.standardizedAssessments >= condition.count;
    case 'personal_records': return f.personalRecords >= condition.count;
    case 'quests_completed': return f.questsCompleted >= condition.count;
    case 'disciplines_practised': return f.disciplinesPractised >= condition.count;
    case 'mastery_hours': return f.maxDisciplineMasteryHours >= condition.hours;
    case 'established_attributes': return f.establishedAttributes >= condition.count;
    case 'rediscovery_started': return f.rediscoveryStarted;
    case 'guild_member': return f.guildMember;
    case 'rivalries_completed': return f.rivalriesCompleted >= condition.count;
    case 'rivalries_won': return f.rivalriesWon >= condition.count;
    case 'challenges_completed': return f.challengesCompleted >= condition.count;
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
