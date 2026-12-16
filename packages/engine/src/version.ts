/**
 * Engine versioning.
 *
 * Every persisted calculation (attribute state, power snapshot, XP entry,
 * calculation run) stores the engine version that produced it, so a result
 * can always be traced back to the exact rule set. Bump:
 *  - PATCH for bug fixes that do not change numeric outputs,
 *  - MINOR when coefficients/benchmarks change (triggers a recalculation),
 *  - MAJOR when the model itself changes shape.
 */
export const ENGINE_VERSION = '1.11.1';

/** Version of the Overall/Physical/Specialization power formula. */
export const POWER_FORMULA_VERSION = 'power-v1';

/** Version of the XP rule set. */
export const XP_RULES_VERSION = 'xp-v2';
