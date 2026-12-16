/**
 * @ascensis/engine: the Ascensis progression engine.
 *
 * Deterministic, versioned game rules with no dependency on a database,
 * a transport or a UI. The API is the only authority that runs these
 * functions for real progression; the mobile app imports the catalogues and
 * types to render forms and explanations.
 */
export * from './version.js';
export * from './types.js';

export * from './util/math.js';
export * from './util/units.js';

export * from './config/confidence.js';
export * from './config/assessments.js';
export * from './config/assessment-guide.js';
export * from './config/attributes.js';
export * from './coaching/attention.js';
export * from './config/disciplines.js';
export * from './config/activities.js';
export * from './config/exercises.js';
export * from './config/muscles.js';
export * from './config/xp.js';
export * from './config/power.js';
export * from './config/ranks.js';
export * from './config/races.js';
export * from './config/classes.js';
export * from './config/appearance.js';
export * from './config/profile.js';
export * from './config/banners.js';
export * from './config/pace.js';
export * from './config/sportFamilies.js';
export * from './content/signature.js';
export * from './content/stickers.js';
export * from './config/games.js';

export * from './activities/validate.js';
export * from './activities/duplicates.js';
export * from './activities/derive.js';
export * from './activities/sources.js';
export * from './activities/sourceApps.js';
export * from './activities/countdown.js';
export * from './activities/heartRate.js';
export * from './activities/match.js';
export * from './activities/wod.js';
export * from './activities/wod-sets.js';
export * from './activities/wod-timer.js';
export * from './config/benchmarks-wod.js';
export * from './assessments/score.js';
export * from './assessments/age.js';
export * from './assessments/suggest.js';
export * from './belts/journey.js';
export * from './bjj/bjj.js';
export * from './sports/hubs.js';
export * from './pause/pause.js';
export * from './config/adaptive.js';
export * from './attributes/compute.js';
export * from './attributes/mastery.js';
export * from './lifestyle/compute.js';
export * from './lifestyle/protected.js';
export * from './cycle/cycle.js';
export * from './games/mind.js';
export * from './games/sudoku.js';
export * from './games/sudoku-grade.js';
export * from './games/math.js';
export * from './util/random.js';
export * from './power/compute.js';
export * from './xp/compute.js';
export * from './xp/explain.js';
export * from './ranks/eligibility.js';
export * from './potential/estimate.js';
export * from './evolution/eligibility.js';
export * from './reassessment/triggers.js';
export * from './quests/evaluate.js';
export * from './quests/challenge-limits.js';
export * from './fairness/compare.js';
export * from './benchmarks/compare.js';
export * from './wellbeing/signals.js';

export * from './content/quests.js';
export * from './content/guilds.js';
export * from './content/achievements.js';
export * from './content/world.js';

export * from './progression.js';

export * from './edition/index.js';

export * from './geo/route.js';
export * from './geo/heatmap.js';
export * from './geo/pitch.js';

export * from './i18n/index.js';
