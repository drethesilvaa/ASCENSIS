import { dailySeed, GAMES, GAMES_CONFIG, MIND_ATTRIBUTES, type MathLevelDef, type SudokuLevelDef } from '@ascensis/engine';
import type { GamesOverview } from '@/api/types';

/** Small helpers shared by the game screens. */

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** The device's calendar day (YYYY-MM-DD), for the daily puzzle when the server cannot be reached. */
export const deviceToday = (now = new Date()): string => new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

/**
 * The games hub without the server: every game and level from the engine,
 * today's daily puzzles from the device's date, no traits or bests. Games
 * still play offline; their results wait in the outbox.
 */
export function offlineOverview(today = deviceToday()): GamesOverview {
  return {
    games: GAMES.map((g) => ({
      key: g.key,
      kind: g.kind,
      name: g.name,
      description: g.description,
      trait: g.trait,
      seconds: g.kind === 'sprint' ? g.seconds : null,
      levels: (g.levels as readonly (SudokuLevelDef | MathLevelDef)[]).map((l) => ({
        key: l.key,
        name: l.name,
        points: l.points,
        xp: l.xp,
        clues: 'clues' in l ? l.clues : null,
        pass: 'pass' in l ? l.pass : null,
        solved: 0,
        bestSeconds: null,
        bestScore: null,
      })),
      totalPoints: 0,
      windowPoints: 0,
      daily: { date: today, level: g.dailyLevel, seed: dailySeed(g.key, today), done: null },
    })),
    traits: MIND_ATTRIBUTES.map((a) => ({ key: a.key as 'logic' | 'quickness' | 'focus', name: a.name, description: a.description, current: null, peak: null })),
    window: { days: GAMES_CONFIG.windowDays, pointsForFull: GAMES_CONFIG.pointsForFull, daysForFull: GAMES_CONFIG.daysForFull, daysPlayed: 0 },
    streak: { current: 0, best: 0, doneToday: false },
    xp: { today: 0, dailyCap: GAMES_CONFIG.dailyXpCap },
  };
}
