import { describe, expect, it } from 'vitest';
import type { TrophyChallenge } from '../src/api/types';
import { challengeMedal, challengeShelf, challengeStats } from '../src/components/share/challengeParts';

const km = (n: number) => `${Math.round(n * 10) / 10} km`;
const room = (id: string, completedAt: string): TrophyChallenge => ({ id, title: id, description: '', kind: 'distance_km', scope: 'friends', startsOn: '2026-11-01', endsOn: '2026-11-30', completedAt });

describe('challenge share card', () => {
  it('carries the result, the goal, the place and the XP', () => {
    expect(challengeStats({ amount: km, progress: 42.34, target: 50, place: { position: 2, of: 8 }, xp: 150 })).toEqual([
      { label: 'Result', value: '42.3 km' },
      { label: 'Goal', value: '50 km' },
      { label: 'Place', value: '2/8' },
      { label: 'XP', value: '+150' },
    ]);
  });

  it('leaves out a reached goal, a place when nobody else was in it, and XP when there was none', () => {
    expect(challengeStats({ amount: km, progress: 50, target: 50, place: { position: 1, of: 1 }, xp: 0 }).map((s) => s.label)).toEqual(['Result']);
  });

  it('shows nothing it does not know (older API builds)', () => {
    expect(challengeStats({ amount: km, progress: undefined })).toEqual([]);
  });

  it('puts the shared medal first, the rest newest first, with no "of" count', () => {
    const all = [room('a', '2026-10-01T10:00:00Z'), room('b', '2026-12-01T10:00:00Z'), room('c', '2026-11-01T10:00:00Z')];
    const shelf = challengeShelf(all, challengeMedal(all[0]!));
    expect(shelf.trophies.map((t) => t.key)).toEqual(['a', 'b', 'c']);
    expect(shelf.of).toBeNull();
    expect(shelf.trophies.every((t) => t.medal === 'challenge')).toBe(true);
  });
});
