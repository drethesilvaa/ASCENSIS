import { MIND_ATTRIBUTES } from '../config/attributes.js';
import { confidenceLevel } from '../config/confidence.js';
import { GAMES_CONFIG as C, getGameLevel } from '../config/games.js';
import type { AttributeResult, GameResultRecord } from '../types.js';
import { addDays, clamp, round, toMs, DAY_MS } from '../util/math.js';
import { masteryTier } from '../config/attributes.js';

/** Points a stored result is worth (0 for an unknown game or level). */
export const gamePoints = (r: Pick<GameResultRecord, 'gameKey' | 'level'>): number => getGameLevel(r.gameKey, r.level)?.points ?? 0;

/**
 * Mind attributes from games solved in the app. Focus is the points earned
 * in the last `windowDays`, scaled so `pointsForFull` reaches 100. It falls
 * when the athlete stops playing, like the lifestyle layer. It is reported on
 * its own and never feeds power, rank or evolution; it can unlock a mind class.
 */
export function computeMind(results: readonly GameResultRecord[], today: string, now: string): AttributeResult[] {
  const from = addDays(today, -(C.windowDays - 1));
  const recent = results.filter((r) => r.localDate >= from && r.localDate <= today);
  const points = recent.reduce((s, r) => s + gamePoints(r), 0);
  const played = results.length > 0;
  const value = played ? round(clamp((points / C.pointsForFull) * 100, 0, 100), 1) : null;
  const confidence = played ? round(clamp(recent.length / C.solvesForConfidence, 0, 1), 3) : 0;
  const days = new Set(results.map((r) => r.localDate)).size;
  const lastAt = results.reduce<string | null>((latest, r) => (latest === null || r.solvedAt > latest ? r.solvedAt : latest), null);
  const ageDays = lastAt ? Math.max(0, (toMs(now) - toMs(lastAt)) / DAY_MS) : null;
  const freshness = ageDays === null ? 'none' : ageDays <= 14 ? 'fresh' : ageDays <= 28 ? 'aging' : ageDays <= 120 ? 'stale' : 'expired';

  return MIND_ATTRIBUTES.map((def) => ({
    key: def.key,
    name: def.name,
    layer: 'mind',
    disciplineKey: null,
    current: value,
    // The engine reports the current value; the store keeps the running maximum.
    peak: value,
    peakAt: value === null ? null : now,
    masteryHours: days,
    masteryUnit: 'days',
    masteryTier: masteryTier(days),
    confidence,
    confidenceLevel: confidenceLevel(confidence, played),
    freshness,
    lastEvidenceAt: lastAt,
    needsReassessment: false,
    coverage: played ? 1 : 0,
    effective: value ?? 0,
    peakEffective: value ?? 0,
    indicators: [],
  }));
}
