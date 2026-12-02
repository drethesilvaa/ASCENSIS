/**
 * XP rules (version: see XP_RULES_VERSION).
 *
 * XP measures participation in the game. It never feeds an attribute or a
 * power rating. Every number below is a deliberate cap against two failure
 * modes: farming (logging more to earn more) and overtraining (doing more
 * than is healthy to earn more).
 */
export const XP_RULES = {
  /** Activity XP that can be earned in one calendar day. */
  dailyActivityCap: 300,
  /**
   * Multiplier by position of the training session within the day.
   * The third and later sessions of a day earn nothing: a third session is
   * allowed, but the game will not pay for it.
   */
  sessionMultipliers: [1, 0.5, 0] as const,
  /** RPE scales the per-minute rate between these bounds (RPE 1 → min, RPE 10 → max). */
  rpeMultiplier: { min: 0.85, max: 1.15, default: 1 },

  /** Flat rewards for lifestyle logs. */
  lifestyle: {
    /** A night inside the healthy 7–9 h band. */
    sleepInBand: 20,
    /** A logged night outside the band: logging is rewarded, sleeping less is not. */
    sleepLogged: 8,
    /** First nutrition log of the day. */
    nutritionLogged: 10,
    /** Reaching the daily water target. */
    hydrationGoal: 10,
    /** A recovery session (first of the day). */
    recoverySession: 12,
    /** A checked-off custom habit (first two per day). */
    habit: 5,
    maxHabitsPerDay: 2,
    /** Light-activity tier: XP for a day's step count (highest tier reached). */
    steps: [
      { steps: 4000, xp: 5 },
      { steps: 7000, xp: 10 },
      { steps: 10000, xp: 15 },
    ],
    /** Lifestyle XP that can be earned in one day. */
    dailyCap: 60,
  },

  /**
   * Completing an assessment: paid once per assessment type per cooldown.
   * `baselineMaxPerDay` replaces `maxPerDay` on one day only: the first day the
   * athlete records tests from the 10-minute baseline, so all six can pay.
   */
  assessment: { xp: 40, cooldownDays: 28, maxPerDay: 3, baselineMaxPerDay: 6 },
  /** A new personal record. */
  personalRecord: { xp: 30, maxPerDay: 2 },
  /** A recorded milestone (belt, competition…). */
  milestone: { xp: 60 },

  /** Flagged activities earn nothing until they are reviewed and accepted. */
  flaggedMultiplier: 0,

  /** Ceiling on the rediscovery XP multiplier. */
  maxRediscoveryMultiplier: 1.3,

  /**
   * Level curve: XP needed to go from level L to L+1 is
   * round10(base × L ^ exponent).
   */
  level: { base: 100, exponent: 1.4, max: 100 },
} as const;
