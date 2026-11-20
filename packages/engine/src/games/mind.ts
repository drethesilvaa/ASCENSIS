import { MIND_ATTRIBUTES } from '../config/attributes.js';
import { confidenceLevel } from '../config/confidence.js';
import { GAMES_CONFIG as C, getGameLevel, MIND_TRAIT_FOR, type GameKey } from '../config/games.js';
import type { AttributeResult, GameResultRecord } from '../types.js';
import { addDays, clamp, round, toMs, DAY_MS } from '../util/math.js';
import { masteryTier } from '../config/attributes.js';

/** Points a stored result is worth: what it was credited with, or its level's points for older records. */
export const gamePoints = (r: Pick<GameResultRecord, 'gameKey' | 'level' | 'points'>): number => r.points ?? getGameLevel(r.gameKey, r.level)?.points ?? 0;

const traitOf = (gameKey: string): string | undefined => MIND_TRAIT_FOR[gameKey as GameKey];

/**
 * Mind attributes from games played in the app, over the last `windowDays`:
 *  - each game's trait (Logic, Quickness) is the points its games earned, scaled
 *    so `pointsForFull` reaches 100;
 *  - Focus is consistency across all games: days with a game played, scaled
 *    so `daysForFull` reaches 100.
 * They fall when the athlete stops playing, like the lifestyle layer. They
 * are reported on their own and never feed power, rank or evolution; they
 * can unlock a mind class.
 */
export function computeMind(results: readonly GameResultRecord[], today: string, now: string): AttributeResult[] {
  const from = addDays(today, -(C.windowDays - 1));
  const inWindow = (r: GameResultRecord) => r.localDate >= from && r.localDate <= today;

  return MIND_ATTRIBUTES.map((def) => {
    const mine = def.key === 'focus' ? results : results.filter((r) => traitOf(r.gameKey) === def.key);
    const recent = mine.filter(inWindow);
    const played = mine.length > 0;
    const raw = def.key === 'focus' ? (new Set(recent.map((r) => r.localDate)).size / C.daysForFull) * 100 : (recent.reduce((s, r) => s + gamePoints(r), 0) / C.pointsForFull) * 100;
    const value = played ? round(clamp(raw, 0, 100), 1) : null;
    const confidence = played ? round(clamp(recent.length / C.solvesForConfidence, 0, 1), 3) : 0;
    const days = new Set(mine.map((r) => r.localDate)).size;
    const lastAt = mine.reduce<string | null>((latest, r) => (latest === null || r.solvedAt > latest ? r.solvedAt : latest), null);
    const ageDays = lastAt ? Math.max(0, (toMs(now) - toMs(lastAt)) / DAY_MS) : null;
    const freshness = ageDays === null ? 'none' : ageDays <= 14 ? 'fresh' : ageDays <= 28 ? 'aging' : ageDays <= 120 ? 'stale' : 'expired';
    return {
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
    } satisfies AttributeResult;
  });
}

/** Consecutive days, ending today or yesterday, with at least one daily puzzle done; and the longest such run. */
export function dailyStreak(dailyDates: readonly string[], today: string): { current: number; best: number; doneToday: boolean } {
  const days = new Set(dailyDates);
  const doneToday = days.has(today);
  let current = 0;
  for (let d = doneToday ? today : addDays(today, -1); days.has(d); d = addDays(d, -1)) current++;
  let best = 0;
  for (const d of days) {
    if (days.has(addDays(d, -1))) continue; // not the start of a run
    let n = 0;
    for (let x = d; days.has(x); x = addDays(x, 1)) n++;
    best = Math.max(best, n);
  }
  return { current, best, doneToday };
}
