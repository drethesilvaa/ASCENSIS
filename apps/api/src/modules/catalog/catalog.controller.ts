import {
  ACTIVITY_TYPES,
  APPEARANCE_OPTIONS,
  ASSESSMENT_TYPES,
  CLASSES,
  CONFIDENCE_LEVELS,
  CORE_ATTRIBUTES,
  DISCIPLINES,
  ENGINE_VERSION,
  EXERCISES,
  FRESHNESS,
  LEADERBOARD_METRICS,
  LIFESTYLE_ATTRIBUTES,
  MASTERY_TIERS,
  POWER_CONFIG,
  POWER_FORMULA_VERSION,
  PRIOR_SCORE,
  RACES,
  RANK_BRACKETS,
  RANKS,
  RIVALRY_METRICS,
  SOURCE_WEIGHT,
  XP_RULES,
  XP_RULES_VERSION,
  getEdition,
} from '@ascensis/engine';
import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/auth.js';

/**
 * The rule set the server is running, published so a client (or a curious
 * athlete) can see exactly how every number is produced.
 */
@Controller()
export class CatalogController {
  @Public()
  @Get('health')
  health() {
    return { status: 'ok', engineVersion: ENGINE_VERSION, edition: getEdition() };
  }

  @Public()
  @Get('catalog')
  catalog() {
    return {
      versions: { engine: ENGINE_VERSION, power: POWER_FORMULA_VERSION, xp: XP_RULES_VERSION },
      attributes: { core: CORE_ATTRIBUTES, lifestyle: LIFESTYLE_ATTRIBUTES },
      disciplines: DISCIPLINES,
      activityTypes: ACTIVITY_TYPES,
      exercises: EXERCISES,
      assessmentTypes: ASSESSMENT_TYPES,
      ranks: RANKS,
      rankBrackets: RANK_BRACKETS,
      races: RACES,
      classes: CLASSES,
      appearance: APPEARANCE_OPTIONS,
      masteryTiers: MASTERY_TIERS,
      rules: {
        power: POWER_CONFIG,
        xp: XP_RULES,
        confidence: { sourceWeight: SOURCE_WEIGHT, levels: CONFIDENCE_LEVELS, freshness: FRESHNESS, prior: PRIOR_SCORE },
      },
      leaderboardMetrics: LEADERBOARD_METRICS,
      rivalryMetrics: RIVALRY_METRICS,
    };
  }
}
