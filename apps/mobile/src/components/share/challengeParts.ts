import type { TrophyChallenge } from '../../api/types';
import type { ShareCardData, ShareTrophy } from './data';

/** A finished challenge as a medal on a card. `kind` is the goal (distance_km, habit_days…), which picks the emblem. */
export function challengeMedal(c: { id: string; title: string; description: string; kind: string }): ShareTrophy {
  return { key: c.id, title: c.title, description: c.description, category: c.kind, icon: 'flag', medal: 'challenge' };
}

/**
 * What the athlete did in it, for the card's tiles: the amount reached (and the
 * goal, when short of it), the place when others were in it, and the XP. `amount` writes a number
 * in the challenge's unit, in the app's language; labels are translated where
 * they are drawn. Pure, so it is tested without the app.
 */
export function challengeStats(r: { amount: (n: number) => string; progress?: number | null; target?: number | null; place?: { position: number; of: number } | null; xp?: number | null }): ShareCardData['stats'] {
  const stats: ShareCardData['stats'] = [];
  if (typeof r.progress === 'number') {
    stats.push({ label: 'Result', value: r.amount(r.progress) });
    // Progress stops at the goal, so the goal only says something when it was not reached.
    if (typeof r.target === 'number' && r.target > r.progress) stats.push({ label: 'Goal', value: r.amount(r.target) });
  }
  if (r.place && r.place.of > 1) stats.push({ label: 'Place', value: `${r.place.position}/${r.place.of}` });
  if (r.xp && r.xp > 0) stats.push({ label: 'XP', value: `+${r.xp}` });
  return stats;
}

/**
 * The challenge-medal shelf for the shelf sticker: the shared medal first, then
 * the others newest first. No "of": there is no fixed set of challenges to collect.
 */
export function challengeShelf(all: readonly TrophyChallenge[], shared: ShareTrophy): NonNullable<ShareCardData['shelf']> {
  const others = all.filter((c) => c.id !== shared.key).sort((a, b) => Date.parse(b.completedAt) - Date.parse(a.completedAt)).map(challengeMedal);
  return { title: 'Challenge medals', trophies: [shared, ...others], of: null };
}
