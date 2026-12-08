import type { QuestDefinition } from '../quests/evaluate.js';

/**
 * Default quest content. Seeded into the database, where it can be edited,
 * extended or retired without a code change. Every definition here must
 * pass `questSafetyIssues` (enforced by a unit test and again by the API
 * when content is written).
 */
export const DEFAULT_QUESTS: readonly QuestDefinition[] = [
  // ───────────── Daily ─────────────
  {
    key: 'daily_move', category: 'daily', title: 'Keep the Lume warm',
    description: 'Complete one training session of at least 20 minutes.',
    lore: 'A banked fire needs only a little wood each day.',
    objective: { kind: 'activity_count', filter: { trainingOnly: true, minDurationMin: 20 }, target: 1 },
    reward: { xp: 40 },
  },
  {
    key: 'daily_walk', category: 'daily', title: 'Walk the lower paths',
    description: 'Walk for 30 minutes.',
    objective: { kind: 'activity_minutes', filter: { typeKeys: ['walking'] }, target: 30 },
    reward: { xp: 25 },
  },
  {
    key: 'daily_steps', category: 'daily', title: 'Tread the long road',
    description: 'Take 7,000 steps today. Any walking counts: to work, with the dog, around the house.',
    lore: 'The oldest climbers say the mountain is mostly walked.',
    objective: { kind: 'step_days', steps: 7000, target: 1 },
    reward: { xp: 20 },
  },
  {
    key: 'daily_mobility', category: 'daily', title: 'Loosen the hinges',
    description: 'Complete a mobility or stretching routine of at least 10 minutes.',
    objective: { kind: 'activity_count', filter: { typeKeys: ['mobility', 'stretching'], minDurationMin: 10 }, target: 1 },
    reward: { xp: 25 },
  },
  {
    key: 'daily_water', category: 'daily', title: 'Fill the waterskin',
    description: 'Reach your daily water target.',
    objective: { kind: 'habit_days', habit: 'hydration_goal', target: 1 },
    reward: { xp: 20 },
  },
  {
    key: 'daily_sleep', category: 'daily', title: 'A full night',
    description: 'Log a full night of sleep: 7 to 9 hours, or your own target from Training preferences.',
    lore: 'The Wardens say more climbs are lost in the night before than on the wall.',
    objective: { kind: 'habit_days', habit: 'sleep_in_band', target: 1 },
    reward: { xp: 25 },
  },
  {
    key: 'daily_meals', category: 'daily', title: 'Provision the camp',
    description: 'Log what you ate today.',
    objective: { kind: 'habit_days', habit: 'nutrition_logged', target: 1 },
    reward: { xp: 20 },
  },

  // ───────────── Bonus (earned by finishing other quests; always offered) ─────────────
  {
    key: 'daily_full_set', category: 'daily', title: 'The full circle',
    description: 'Finish all of today\'s daily quests.',
    objective: { kind: 'daily_set', target: 1 },
    reward: { xp: 30 },
  },
  {
    key: 'weekly_stamp_card', category: 'weekly', title: 'Five fires lit',
    description: 'Finish at least one daily quest on five days this week. Any five days, they need not be in a row.',
    lore: 'A missed day takes nothing away. It only waits to be lit.',
    objective: { kind: 'daily_days', target: 5 },
    reward: { xp: 120 },
  },

  // ───────────── Gentle (one day, only when asked for on a hard day) ─────────────
  // No reward of their own: the session earns its usual XP and nothing more. Titles and
  // descriptions never say why the quest was offered.
  {
    key: 'gentle_walk', category: 'gentle', title: 'Easy walk',
    description: 'A 10 to 20 minute walk at an easy pace. Skipping it costs nothing.',
    objective: { kind: 'activity_minutes', filter: { typeKeys: ['walking'] }, target: 10 },
    reward: { xp: 0 },
  },
  {
    key: 'gentle_yoga', category: 'gentle', title: 'Gentle yoga',
    description: 'A short, gentle yoga session of 10 minutes or more. Skipping it costs nothing.',
    objective: { kind: 'activity_minutes', filter: { typeKeys: ['yoga'] }, target: 10 },
    reward: { xp: 0 },
  },
  {
    key: 'gentle_mobility', category: 'gentle', title: 'Easy mobility',
    description: '10 minutes of mobility or stretching, as light as feels good. Skipping it costs nothing.',
    objective: { kind: 'activity_minutes', filter: { typeKeys: ['mobility', 'stretching'] }, target: 10 },
    reward: { xp: 0 },
  },
  {
    key: 'gentle_swim', category: 'gentle', title: 'Easy swim',
    description: 'An easy swim of 10 minutes or more. Skipping it costs nothing.',
    objective: { kind: 'activity_minutes', filter: { typeKeys: ['swimming'] }, target: 10 },
    reward: { xp: 0 },
  },

  // ───────────── Weekly ─────────────
  {
    key: 'weekly_three_sessions', category: 'weekly', title: 'Three ascents',
    description: 'Complete three training sessions this week.',
    objective: { kind: 'activity_count', filter: { trainingOnly: true, minDurationMin: 20 }, target: 3 },
    reward: { xp: 150 },
  },
  {
    key: 'weekly_strength_three', category: 'weekly', title: 'The Iron Vigil', disciplineKey: 'strength',
    description: 'Complete three strength sessions this week.',
    lore: 'Three nights at the anvil. The fourth is for rest.',
    objective: { kind: 'activity_count', filter: { disciplineKeys: ['strength'] }, target: 3 },
    reward: { xp: 160 },
  },
  {
    key: 'weekly_run_10k', category: 'weekly', title: 'Ten thousand paces', disciplineKey: 'running',
    description: 'Run 10 kilometres over the week.',
    objective: { kind: 'distance_km', filter: { typeKeys: ['running'] }, target: 10 },
    reward: { xp: 160 },
  },
  {
    key: 'weekly_mat_time', category: 'weekly', title: 'Time on the mat', disciplineKey: 'bjj',
    description: 'Train Brazilian Jiu-Jitsu twice this week.',
    objective: { kind: 'activity_count', filter: { disciplineKeys: ['bjj'] }, target: 2 },
    reward: { xp: 150 },
  },
  {
    key: 'weekly_ride', category: 'weekly', title: 'The Wheelbound Way', disciplineKey: 'cycling',
    description: 'Ride 60 kilometres over the week.',
    objective: { kind: 'distance_km', filter: { typeKeys: ['cycling'] }, target: 60 },
    reward: { xp: 150 },
  },
  {
    key: 'weekly_swim', category: 'weekly', title: 'Tidecall', disciplineKey: 'swimming',
    description: 'Swim twice this week.',
    objective: { kind: 'activity_count', filter: { typeKeys: ['swimming'] }, target: 2 },
    reward: { xp: 150 },
  },
  {
    key: 'weekly_rest', category: 'weekly', title: 'Honour the rest',
    description: 'Take two rest days between training sessions this week.',
    lore: 'The mountain is climbed in the pauses as much as in the steps.',
    objective: { kind: 'rest_days', target: 2 },
    reward: { xp: 80 },
  },
  {
    key: 'weekly_mobility', category: 'weekly', title: 'Supple as water',
    description: 'Complete two mobility or stretching routines this week.',
    objective: { kind: 'activity_count', filter: { recoveryOnly: true, minDurationMin: 10 }, target: 2 },
    reward: { xp: 90 },
  },
  {
    key: 'weekly_sleep_rhythm', category: 'weekly', title: 'Keep the same hour',
    description: 'Log five nights with bedtimes within about an hour of each other.',
    objective: { kind: 'sleep_regularity', maxBedtimeStdMin: 60, minNights: 5 },
    reward: { xp: 120 },
  },
  {
    key: 'weekly_hydration', category: 'weekly', title: 'Keep the well filled',
    description: 'Reach your daily water target on five days this week.',
    objective: { kind: 'habit_days', habit: 'hydration_goal', target: 5 },
    reward: { xp: 100 },
  },
  {
    key: 'weekly_sleep', category: 'weekly', title: 'Protect the recovery window',
    description: 'Log five nights within your sleep target this week.',
    objective: { kind: 'habit_days', habit: 'sleep_in_band', target: 5 },
    reward: { xp: 120 },
  },
  {
    key: 'weekly_recovery', category: 'weekly', title: 'Make room to recover',
    description: 'Complete three mobility or stretching routines of at least 10 minutes this week.',
    objective: { kind: 'activity_count', filter: { recoveryOnly: true, minDurationMin: 10 }, target: 3 },
    reward: { xp: 100 },
  },
  {
    key: 'weekly_walk', category: 'weekly', title: 'Easy miles',
    description: 'Walk for 90 minutes over the week.',
    objective: { kind: 'activity_minutes', filter: { typeKeys: ['walking'] }, target: 90 },
    reward: { xp: 100 },
  },
  {
    key: 'weekly_assessment', category: 'weekly', title: 'Measure the climb', minLevel: 2,
    description: 'Complete one assessment this week.',
    lore: 'The Concord records what is shown, not what is claimed.',
    objective: { kind: 'assessment_completed', target: 1 },
    reward: { xp: 100 },
  },
  {
    key: 'weekly_rekindle', category: 'weekly', title: 'Rekindling', rediscoveryOnly: true,
    description: 'Return to a discipline you once practised: complete two sessions this week.',
    lore: 'The path remembers your feet. Walk it again and see.',
    objective: { kind: 'activity_count', filter: { trainingOnly: true }, target: 2 },
    reward: { xp: 180 },
  },

  // ───────────── Monthly ─────────────
  {
    key: 'monthly_constancy', category: 'monthly', title: 'The Long Month',
    description: 'Train on twelve different days this month.',
    objective: { kind: 'active_days', target: 12 },
    reward: { xp: 400 },
  },
  {
    key: 'monthly_record', category: 'monthly', title: 'A line crossed', minLevel: 3,
    description: 'Set one personal record this month.',
    objective: { kind: 'personal_record', target: 1 },
    reward: { xp: 300 },
  },
  {
    key: 'monthly_three_tests', category: 'monthly', title: 'The Trial of Measures', minLevel: 4,
    description: 'Complete three assessments this month.',
    objective: { kind: 'assessment_completed', target: 3 },
    reward: { xp: 350 },
  },

  // ───────────── Milestones ─────────────
  {
    key: 'milestone_first_step', category: 'milestone', title: 'The First Step',
    description: 'Log your first activity.',
    lore: 'Every name on the Concord stair began with one.',
    objective: { kind: 'activity_count', target: 1 },
    reward: { xp: 60, achievementKey: 'first_step' },
  },
  {
    key: 'milestone_first_measure', category: 'milestone', title: 'First Measure',
    description: 'Complete your first assessment.',
    objective: { kind: 'assessment_completed', target: 1 },
    reward: { xp: 80, achievementKey: 'first_measure' },
  },
  {
    key: 'milestone_fifty_sessions', category: 'milestone', title: 'Fifty Ascents',
    description: 'Complete fifty training sessions.',
    objective: { kind: 'activity_count', filter: { trainingOnly: true }, target: 50 },
    reward: { xp: 400, achievementKey: 'fifty_ascents' },
  },

  // ───────────── Guild (collective, weekly) ─────────────
  // Targets are written for a guild of ten (GUILD_GOAL_REFERENCE_SIZE) and
  // scaled to each guild's size. Each guild's leader picks two per week.
  {
    key: 'guild_forty_sessions', category: 'guild', title: 'The Banner Climbs',
    description: 'As a guild, complete training sessions of at least 20 minutes this week. Four each, for a guild of ten.',
    objective: { kind: 'activity_count', filter: { trainingOnly: true, minDurationMin: 20 }, target: 40 },
    reward: { xp: 200 },
  },
  {
    key: 'guild_shared_road', category: 'guild', title: 'The Shared Road',
    description: 'As a guild, cover distance on foot this week. 15 km each, for a guild of ten.',
    objective: { kind: 'distance_km', filter: { typeKeys: ['running', 'walking'] }, target: 150 },
    reward: { xp: 200 },
  },
  {
    key: 'guild_long_hours', category: 'guild', title: 'The Long Watch',
    description: 'As a guild, train for many minutes this week. Two and a half hours each, for a guild of ten.',
    objective: { kind: 'activity_minutes', filter: { trainingOnly: true }, target: 1500 },
    reward: { xp: 200 },
  },
  {
    key: 'guild_many_days', category: 'guild', title: 'Fires on Every Ridge',
    description: 'As a guild, train on as many days as you can this week. Three days each, for a guild of ten. Rest days still count as rest.',
    objective: { kind: 'active_days', filter: { trainingOnly: true }, target: 30 },
    reward: { xp: 200 },
  },
  {
    key: 'guild_iron_week', category: 'guild', title: 'The Guild Forge',
    description: 'As a guild, complete strength sessions this week. Two each, for a guild of ten.',
    objective: { kind: 'activity_count', filter: { disciplineKeys: ['strength'] }, target: 20 },
    reward: { xp: 200 },
  },
  {
    key: 'guild_recovery', category: 'guild', title: 'Mend the Ropes',
    description: 'As a guild, complete mobility or stretching routines of at least 10 minutes this week. Two each, for a guild of ten.',
    objective: { kind: 'activity_count', filter: { recoveryOnly: true, minDurationMin: 10 }, target: 20 },
    reward: { xp: 150 },
  },

  // ───────────── Friends (two paired friends, weekly) ─────────────
  {
    key: 'friends_sessions', category: 'friends', title: 'Two ropes, one climb',
    description: 'Together with your partner, complete six training sessions this week.',
    objective: { kind: 'activity_count', filter: { trainingOnly: true, minDurationMin: 20 }, target: 6 },
    reward: { xp: 150 },
  },
  {
    key: 'friends_minutes', category: 'friends', title: 'Shared hours',
    description: 'Together with your partner, train for 300 minutes this week.',
    objective: { kind: 'activity_minutes', filter: { trainingOnly: true }, target: 300 },
    reward: { xp: 150 },
  },
  {
    key: 'friends_active_days', category: 'friends', title: 'Side by side',
    description: 'Between you and your partner, train on eight days this week.',
    objective: { kind: 'active_days', target: 8 },
    reward: { xp: 150 },
  },

  // ───────────── Community (collective, monthly) ─────────────
  {
    key: 'community_thousand_fires', category: 'community', title: 'A Thousand Fires',
    description: 'Together, the realm logs one thousand training sessions this month.',
    lore: 'Seen from the summit, the valley at night is all small fires. Add yours.',
    objective: { kind: 'activity_count', filter: { trainingOnly: true, minDurationMin: 20 }, target: 1000 },
    reward: { xp: 250 },
  },
];
