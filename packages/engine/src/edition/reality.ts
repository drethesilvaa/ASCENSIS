/**
 * The Reality edition: the same rules as the fantasy game, told in plain
 * real-world terms. Every key (rank, race, class, quest…) is unchanged, so
 * progression, data and the API contract are identical; only names and
 * words differ.
 *
 * Heroes are real-world archetypes, not named athletes: their figures come
 * from what elite performers in each sport typically achieve.
 */
import type { HeroDefinition, LoreEntryDefinition, UniverseDefinition } from '../content/world.js';
import type { EditionCopy, EditionText } from './types.js';

export const REALITY_TEXT: EditionText = {
  ranks: {
    dormant: { name: 'Beginner', epithet: 'Everyone starts here', lore: 'Every athlete starts here, with nothing measured yet and everything ahead. The only requirement is to begin.' },
    stirring: { name: 'Novice', epithet: 'The habit is forming', lore: 'The first weeks of consistent training. Most of what you gain now is learning to show up, and the body starts to adapt.' },
    wayfarer: { name: 'Active', epithet: 'Training is part of the week', lore: 'Training has become routine. You have measurable results in more than one area and they are moving.' },
    ridgewalker: { name: 'Intermediate', epithet: 'Measured and improving', lore: 'You have tested yourself under a standard protocol, and several capacities are clearly above the general population.' },
    cragsworn: { name: 'Proficient', epithet: 'Above most gym-goers', lore: 'Proficient athletes have a broad, tested base. Most recreational athletes never get this far.' },
    stormcrest: { name: 'Advanced', epithet: 'Club-level athlete', lore: 'Advanced athletes combine a strong general base with real depth in a sport, the level of a committed club competitor.' },
    highwarden: { name: 'Expert', epithet: 'Regional standard', lore: 'Expert athletes compete or could compete at regional level. Their numbers hold up across many tests, not just one.' },
    skyreach: { name: 'Competitive', epithet: 'National-level numbers', lore: 'Few people train long and smart enough to reach this level without injury or burnout. It takes years of patient work.' },
    zenithbound: { name: 'Elite', epithet: 'Among the very best', lore: 'Elite athletes post results that stand next to national-team performers, and have verified results to show for it.' },
    apex_ascendant: { name: 'World Class', epithet: 'The top of the sport', lore: 'World Class is the level of the best performers on the planet: complete, verified, and sustained over time.' },
  },
  brackets: {
    foothills: { name: 'Getting started' },
    ridges: { name: 'Club level' },
    heights: { name: 'Advanced' },
    summit: { name: 'Elite' },
  },
  races: {
    human: { name: 'Everyday Athlete', aspect: 'Starting out', tagline: 'Where every athlete begins.', lore: 'Everyone begins as an everyday athlete. Your training decides what kind of athlete you become.' },
    wakened: { name: 'Trained Athlete', aspect: 'Consistency', tagline: 'Your body has started to adapt.', lore: 'A trained athlete has been consistent long enough for real, measurable adaptation: better numbers, faster recovery and a habit that sticks.' },
    stoneblood: { name: 'Strength Athlete', aspect: 'Strength', tagline: 'Built to move heavy things.', lore: 'Strength athletes, such as powerlifters, weightlifters and strongmen, build their training around maximal force and the patience to add weight slowly.' },
    galeborn: { name: 'Endurance Athlete', aspect: 'Endurance', tagline: 'Go far, and go again.', lore: 'Endurance athletes, such as runners, cyclists, rowers and triathletes, train the engine: aerobic capacity, pacing and the ability to hold effort for hours.' },
    tidewoven: { name: 'Mobility Athlete', aspect: 'Mobility', tagline: 'Range, control and recovery.', lore: 'Mobility athletes, such as gymnasts, dancers and climbers, train range of motion with control, and take recovery and lifestyle as seriously as training.' },
    emberheart: { name: 'Power Athlete', aspect: 'Power', tagline: 'Maximum output, right now.', lore: 'Power athletes, such as sprinters, jumpers and throwers, train short, maximal efforts and rest fully between them.' },
    duskstrider: { name: 'Agility Athlete', aspect: 'Agility', tagline: 'Quick feet, quick decisions.', lore: 'Agility athletes, such as court and field players and combat athletes, train change of direction, reaction and balance on any surface.' },
    solari: { name: 'Complete Athlete', aspect: 'All-round', tagline: 'No weak area left.', lore: 'The complete athlete is the decathlete type: high standards in every capacity at once. It is rare because it demands balance, not excess.' },
    nocturne: { name: 'Specialist', aspect: 'Depth', tagline: 'One sport, all the way.', lore: 'A specialist has spent thousands of hours on a single sport and reached real depth in it. Not complete, but exceptional at what they do.' },
  },
  classes: {
    vanguard: { name: 'Powerhouse', archetype: 'Strength and power', tagline: 'Force, delivered fast.', lore: 'Powerhouses combine strength with explosiveness: the profile of throwers, weightlifters and front-row forwards.' },
    bulwark: { name: 'Workhorse', archetype: 'Durability', tagline: 'Still going at the end.', lore: 'Workhorses win by being strong, fit and recovered when everyone else is tired: the profile of rowers, grapplers and hybrid athletes.' },
    shadeblade: { name: 'Speedster', archetype: 'Speed and agility', tagline: 'First to the ball.', lore: 'Speedsters are built on acceleration, change of direction and coordination: the profile of wingers, boxers and court players.' },
    pathfinder: { name: 'Distance Specialist', archetype: 'Endurance', tagline: 'The longer the better.', lore: 'Distance specialists have a big aerobic engine and the pacing to use it: the profile of marathoners, cyclists and triathletes.' },
    lumenweaver: { name: 'Habit Builder', archetype: 'Consistency', tagline: 'Performance is a daily habit.', lore: 'Habit builders win off the field: consistent sleep, nutrition, hydration and routine, the foundation every other quality is built on.' },
    stillhand: { name: 'Mover', archetype: 'Mobility and control', tagline: 'Nothing wasted, nothing forced.', lore: 'Movers have range in every joint and control at the end of it: the profile of gymnasts, climbers and martial artists.' },
    seer: { name: 'Strategist', archetype: 'Focus', tagline: 'Sharp in body and mind.', lore: 'Strategists train the mind alongside the body: regular puzzles in the app and a steady weekly training rhythm.' },
  },
  quests: {
    daily_move: { title: 'Move today', lore: 'A little every day beats a lot once a week.' },
    daily_walk: { title: 'Get your steps in' },
    daily_mobility: { title: 'Mobility session' },
    daily_water: { title: 'Stay hydrated' },
    daily_sleep: { title: 'A full night', lore: 'Recovery starts the night before. Most training plans fail in bed, not in the gym.' },
    daily_meals: { title: 'Eat well today' },
    daily_steps: { title: 'Hit your step goal', lore: 'Everyday walking adds up to more than most workouts.' },
    daily_full_set: { title: 'Full set', description: 'Finish all of today\'s daily goals.' },
    weekly_stamp_card: { title: 'Five-day week', description: 'Finish at least one daily goal on five days this week. Any five days, they don\'t need to be in a row.', lore: 'A missed day costs nothing. Any five days count.' },
    friends_sessions: { title: 'Six sessions together' },
    friends_minutes: { title: '300 minutes together' },
    friends_active_days: { title: 'Eight days together' },
    weekly_three_sessions: { title: 'Three sessions' },
    weekly_strength_three: { title: 'Strength week', lore: 'Three strength sessions. The fourth day is for recovery.' },
    weekly_run_10k: { title: '10K week' },
    weekly_mat_time: { title: 'Time on the mat' },
    weekly_ride: { title: 'Ride week' },
    weekly_swim: { title: 'Pool week' },
    weekly_rest: { title: 'Take your rest days', lore: 'Adaptation happens during recovery, not during the workout.' },
    weekly_mobility: { title: 'Mobility week' },
    weekly_sleep_rhythm: { title: 'Consistent bedtime' },
    weekly_hydration: { title: 'Hydration week' },
    weekly_sleep: { title: 'Sleep well this week' },
    weekly_recovery: { title: 'Recovery week' },
    weekly_walk: { title: 'Easy miles' },
    weekly_assessment: { title: 'Test yourself', lore: 'What gets measured gets improved. Only tested results count.' },
    weekly_rekindle: { title: 'Comeback week', lore: 'Muscle memory is real. Pick it back up and see.' },
    monthly_constancy: { title: 'Consistent month' },
    monthly_record: { title: 'New personal best' },
    monthly_three_tests: { title: 'Testing month' },
    milestone_first_step: { title: 'First session', lore: 'Every athlete on the leaderboard started with one.' },
    milestone_first_measure: { title: 'First test' },
    milestone_fifty_sessions: { title: 'Fifty sessions' },
    guild_forty_sessions: { title: 'Team effort' },
    guild_shared_road: { title: 'Shared distance' },
    guild_long_hours: { title: 'Team minutes' },
    guild_many_days: { title: 'Active days together' },
    guild_iron_week: { title: 'Team strength week' },
    guild_recovery: { title: 'Team recovery week' },
    community_thousand_fires: { title: 'The Thousand Sessions', description: 'Together, the community logs one thousand training sessions this month.', lore: 'One session each. Thousands together.' },
  },
  achievements: {
    first_step: { title: 'First session' },
    first_measure: { title: 'First test' },
    fifty_ascents: { title: 'Fifty sessions' },
    four_weeks: { title: 'A month of training' },
    twelve_weeks: { title: 'A full season' },
    fifty_two_weeks: { title: 'A year of training' },
    level_25: { title: 'Level 25' },
    rank_wayfarer: { title: 'Active', description: 'Reached the Active rank.' },
    rank_cragsworn: { title: 'Proficient', description: 'Reached the Proficient rank.' },
    rank_highwarden: { title: 'Expert', description: 'Reached the Expert rank.' },
    wakened: { title: 'Trained', description: 'Your training paid off: you became a Trained Athlete.' },
    attuned: { title: 'Found your type', description: 'Earned an athlete profile: strength, endurance, mobility, power or agility.' },
    exalted: { title: 'Top profile', description: 'Became a Complete Athlete or a Specialist.' },
    three_measures: { title: 'Tested, not guessed', description: 'Three standardized tests on record.' },
    eight_measures: { title: 'Fully tested', description: 'Eight standardized tests on record.' },
    hundred_quests: { title: 'Goal machine', description: 'Completed one hundred quests.' },
    ten_quests: { title: 'Goal getter', description: 'Completed ten quests.' },
    rekindled: { title: 'Comeback', description: 'Returned to a discipline you had stopped.' },
    banner: { title: 'Team player', description: 'Joined a guild.' },
    streak_3: { title: '3-day streak' },
    streak_7: { title: '7-day streak' },
    streak_30: { title: '30-day streak' },
    streak_100: { title: '100-day streak' },
    games_100: { title: '100 games' },
    games_500: { title: '500 games' },
    first_stripe: { title: 'First stripe' },
    belt_promotion: { title: 'New belt' },
    belt_hundred_hours: { title: '100 hours at your belt' },
    belt_verified: { title: 'Coach-verified belt' },
  },
};

export const REALITY_COPY: EditionCopy = {
  formUnreachable: 'That athlete profile cannot be reached from your current one.',
  reattuneCooldown: (days) => `You can switch athlete profile again ${days} days from now.`,
  loreStage: (stage) => (stage === 1 ? 'Become a Trained Athlete' : stage === 2 ? 'Earn an athlete profile' : 'Become a Complete Athlete or a Specialist'),
  rivalryPlaces: ['the local track', 'the club gym', 'the park loop', 'the open water', 'the leaderboard'],
  rivalryNarrative: (a, b, metric, days, place) => `${a} and ${b} agreed to a ${days}-day challenge on ${metric}, settled at ${place}. Each is measured against their own baseline.`,
  heroesNotice: 'Benchmarks are archetypes, not real people. Their attributes are reference levels drawn from typical performance at that level, and the figures vary with sex and weight class.',
};

export const REALITY_HEROES: readonly HeroDefinition[] = [
  {
    key: 'club_athlete', name: 'The Club Athlete', epithet: 'Committed and competitive', archetype: 'A reachable all-round standard', tier: 'club',
    raceKey: 'solari', classKey: 'bulwark', rankKey: 'stormcrest',
    lore: 'Club athletes train four or five times a week, race or compete a few times a year and fit it all around work and family. They are not built for one event, but they are clearly fitter than most people in the gym.',
    quote: 'Nobody pays me to train. I do it anyway, and it shows.',
    attributes: { strength: 60, endurance: 62, speed: 56, agility: 56, mobility: 54, explosiveness: 56, coordination: 58, recovery: 60 },
    palette: { primary: '#5BB98C', secondary: '#173326' },
    anchors: ['5 km run: around 20–22 minutes', 'Back squat: around 1.5 times bodyweight', 'Four to five training sessions a week'],
  },
  {
    key: 'brannoch', name: 'The Olympic Weightlifter', epithet: 'World-class strength', archetype: 'Exceptional strength',
    raceKey: 'stoneblood', classKey: 'vanguard', rankKey: 'zenithbound', disciplineKey: 'strength',
    lore: 'Elite weightlifters snatch and clean and jerk well over twice their bodyweight; the heaviest men have put more than 260 kg overhead. They train most days, with technique work as heavy as the loads.',
    quote: 'Heavy is a skill. Practise it often, and rest like it matters.',
    attributes: { strength: 96, endurance: 58, speed: 52, agility: 48, mobility: 55, explosiveness: 84, coordination: 62, recovery: 70 },
    palette: { primary: '#C9A36B', secondary: '#3B2E22' },
    anchors: ['Clean and jerk: over twice bodyweight', 'Snatch: around 1.7 times bodyweight', 'Back squat: around three times bodyweight'],
  },
  {
    key: 'ysolde', name: 'The Marathoner', epithet: 'World-class endurance', archetype: 'Exceptional endurance',
    raceKey: 'galeborn', classKey: 'pathfinder', rankKey: 'zenithbound', disciplineKey: 'running',
    lore: 'World-class marathoners hold under three minutes per kilometre for 42.2 km, and the best finish close to two hours. Most of their weekly mileage is run easy, so the hard days can be truly hard.',
    quote: 'Anyone can go fast. Go far, and arrive able to go again.',
    attributes: { strength: 54, endurance: 97, speed: 78, agility: 62, mobility: 66, explosiveness: 50, coordination: 68, recovery: 90 },
    palette: { primary: '#7FD6C2', secondary: '#173B3A' },
    anchors: ['Marathon: about 2:03–2:10 for men, 2:14–2:25 for women', 'Pace: under 3:05 per kilometre for 42.2 km', 'VO₂max: typically 70–85 ml/kg/min'],
  },
  {
    key: 'tavi', name: 'The Pro Boxer', epithet: 'World-class speed', archetype: 'Exceptional speed and agility',
    raceKey: 'duskstrider', classKey: 'shadeblade', rankKey: 'skyreach', disciplineKey: 'striking',
    lore: 'Professional boxers combine hand speed, footwork and reaction with the conditioning to fight twelve three-minute rounds. Their roadwork and skipping are as much a part of the craft as sparring.',
    quote: 'You do not need to be faster. You need to start sooner.',
    attributes: { strength: 56, endurance: 68, speed: 95, agility: 96, mobility: 74, explosiveness: 86, coordination: 90, recovery: 66 },
    palette: { primary: '#A78BFA', secondary: '#231A47' },
    anchors: ['Up to twelve rounds of three minutes', 'Roadwork: 5–8 km on most mornings', 'VO₂max: typically 55–65 ml/kg/min'],
  },
  {
    key: 'mirelle', name: 'The Gymnast', epithet: 'World-class mobility', archetype: 'Exceptional mobility and control',
    raceKey: 'tidewoven', classKey: 'stillhand', rankKey: 'skyreach',
    lore: 'Elite gymnasts pair full splits and open shoulders with the strength to control their bodyweight in any position. Years of daily practice and careful recovery sit behind every routine.',
    quote: 'Range is strength you have not loaded yet.',
    attributes: { strength: 62, endurance: 70, speed: 60, agility: 78, mobility: 97, explosiveness: 58, coordination: 94, recovery: 92 },
    palette: { primary: '#6FA8F0', secondary: '#162A4D' },
    anchors: ['Full front and side splits', 'Strict pull-ups: 20 or more', 'Freestanding handstand: a minute or longer'],
  },
  {
    key: 'dagna', name: 'The Black Belt Grappler', epithet: 'World-class control', archetype: 'Grappling and positional control',
    raceKey: 'stoneblood', classKey: 'bulwark', rankKey: 'skyreach', disciplineKey: 'bjj',
    lore: 'A Brazilian jiu-jitsu black belt usually takes ten years or more of steady training. The best win with position, timing and patience, often against bigger opponents.',
    quote: 'You do not need to be stronger. You need them tired, and wrong.',
    attributes: { strength: 82, endurance: 80, speed: 58, agility: 70, mobility: 84, explosiveness: 64, coordination: 86, recovery: 78 },
    palette: { primary: '#D98C5F', secondary: '#3A2418' },
    anchors: ['Ten years or more to reach black belt', 'Matches of up to ten minutes', 'Five to six training sessions a week'],
  },
  {
    key: 'oryn', name: 'The Decathlete', epithet: 'World-class all-rounder', archetype: 'Balanced excellence',
    raceKey: 'solari', classKey: 'bulwark', rankKey: 'apex_ascendant',
    lore: 'Ten events in two days: 100 m, long jump, shot put, high jump, 400 m, 110 m hurdles, discus, pole vault, javelin and 1500 m. Decathletes are rarely the best at any one, but close to the best at all of them.',
    quote: 'No great gift, and no great gap. That turned out to be the same thing.',
    attributes: { strength: 86, endurance: 86, speed: 84, agility: 85, mobility: 86, explosiveness: 85, coordination: 87, recovery: 88 },
    palette: { primary: '#F2C94C', secondary: '#4A3A12' },
    anchors: ['Elite totals: 8,000 points or more', '100 m: around 10.5–11 s', '1500 m: around 4:20–4:40'],
  },
];

export const REALITY_UNIVERSES: readonly UniverseDefinition[] = [
  {
    key: 'common_realm', name: 'Global', tagline: 'Every athlete.', isDefault: true,
    description: 'Everyone on Ascensis. Ranked on Overall Power within your rank bracket, and on Ascent Rate: progress relative to your own starting point.',
    disciplineKeys: null, defaultMetric: 'overall_power', palette: { primary: '#C9D1E3', secondary: '#2A3142' },
  },
  {
    key: 'ironhold', name: 'Strength', tagline: 'Powerlifting, weightlifting and gym strength.',
    description: 'Ranked on strength training power.',
    disciplineKeys: ['strength'], defaultMetric: 'specialization_power', palette: { primary: '#C9A36B', secondary: '#3B2E22' },
  },
  {
    key: 'the_long_road', name: 'Endurance', tagline: 'Running, cycling and swimming.',
    description: 'For runners, riders and swimmers, ranked on endurance sport power.',
    disciplineKeys: ['running', 'cycling', 'swimming'], defaultMetric: 'specialization_power', palette: { primary: '#7FD6C2', secondary: '#173B3A' },
  },
  {
    key: 'the_circle', name: 'Combat Sports', tagline: 'Grappling and striking.',
    description: 'Brazilian jiu-jitsu, boxing, kickboxing and other combat sports.',
    disciplineKeys: ['bjj', 'striking', 'judo', 'wrestling', 'karate'], defaultMetric: 'specialization_power', palette: { primary: '#D9667E', secondary: '#3D1820' },
  },
  {
    key: 'the_high_court', name: 'Team & Racket Sports', tagline: 'Fields, courts and nets.',
    description: 'Football, basketball, tennis and padel.',
    disciplineKeys: ['football', 'basketball', 'racket'], defaultMetric: 'specialization_power', palette: { primary: '#5B8DEF', secondary: '#162447' },
  },
];

export const REALITY_LORE: readonly LoreEntryDefinition[] = [
  {
    key: 'chapter_1_the_foot_of_the_spire', kind: 'chapter', order: 1, title: 'Day One', subtitle: 'Guide 1',
    body: 'Ascensis turns your real training into a profile you can measure and improve.\n\nEverything starts empty: no rank, no numbers, nothing assumed. We do not score what you tell us you can do; we score what you log and test. Log a workout, a run, last night\'s sleep, and your profile starts to move.',
  },
  {
    key: 'chapter_2_the_stirring', kind: 'chapter', order: 2, title: 'Momentum', subtitle: 'Guide 2', unlock: { minRankTier: 2 },
    body: 'The first few weeks are about consistency, not intensity. Most people who start training stop within a month, so showing up regularly is the real achievement at this stage.\n\nRecovery counts as much as effort. Sleep, rest days and food are part of the plan, not a break from it.',
  },
  {
    key: 'chapter_3_the_valley_behind', kind: 'chapter', order: 3, title: 'Find Your People', subtitle: 'Guide 3', unlock: { minRankTier: 3 },
    body: 'Training is easier with others. Guilds are teams that train toward shared weekly goals and keep each other accountable.\n\nRivalries are short, fair head-to-head challenges, each person measured against their own baseline. A good rival is someone slightly ahead of you who keeps you honest.',
  },
  {
    key: 'chapter_4_first_light', kind: 'chapter', order: 4, title: 'Trained', subtitle: 'Guide 4', unlock: { minEvolutionStage: 1 },
    body: 'You are now a Trained Athlete: your body has adapted in ways the numbers can show.\n\nFrom here, your profile will start to point toward a type: Strength, Endurance, Mobility, Power or Agility. You do not pick it; your tested results decide which ones you qualify for.',
  },
  {
    key: 'chapter_5_the_five_doors', kind: 'chapter', order: 5, title: 'Your Athlete Profile', subtitle: 'Guide 5', unlock: { minEvolutionStage: 2 },
    body: 'Your athlete profile describes how you train today, not a permanent label. People change sports: a lifter starts running, a runner finds jiu-jitsu.\n\nYou can switch profile when you qualify for another one, and nothing you earned is erased. Your history stays on record; your current level has to be shown again.',
  },
  {
    key: 'codex_lume', kind: 'codex', order: 10, title: 'How You Are Measured',
    body: 'Ascensis scores eight core attributes: strength, endurance, speed, agility, mobility, explosiveness, coordination and recovery. Each one comes from standardized tests and logged training, compared with population and elite reference tables for your sex and bodyweight.\n\nEvery score shows its confidence. A single estimate counts for less than a repeated, standardized test.',
  },
  {
    key: 'codex_concord', kind: 'codex', order: 11, title: 'Ranks and Fair Measures',
    body: 'There are ten ranks, from Beginner to World Class. A rank rests on what you have demonstrated under a fair measure, never on hours spent or on what you report about yourself.\n\nHigher ranks require standardized tests and, at the top, verified results such as official competition times.',
  },
  {
    key: 'codex_power', kind: 'codex', order: 12, title: 'On Power',
    body: 'There are three power scores. Physical Power is your general capacity. Specialization Power is your depth in a sport. Overall Power combines the two with the consistency of your habits.\n\nNone of them says one person is better than another. A runner and a grappler are measured differently. Ascensis always shows how each number was calculated.',
  },
  {
    key: 'codex_rekindling', kind: 'codex', order: 13, title: 'Coming Back',
    body: 'Returning to a sport you used to practise is called a comeback. Your past experience is recognised, and the first weeks back are rewarded.\n\nWhat a comeback never does is pretend: your current level is measured from what you can do today.',
  },
  {
    key: 'event_thousand_fires', kind: 'event', order: 20, title: 'The Thousand Sessions',
    body: 'Once a month the whole community works toward a single goal: one thousand training sessions, counted together. If it is reached by the end of the month, everyone who contributed earns the reward.',
  },
];
