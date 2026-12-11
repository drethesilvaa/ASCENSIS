import type { QuestObjective } from '@ascensis/engine';
import type { ChallengeDetail, TrophyChallenge } from '@/api/types';
import { amount, objectiveUnit } from '@/lib/challenges';
import { trMaybe } from '@/lib/i18n';
import { challengeMedal, challengeShelf, challengeStats } from './challengeParts';
import { shareDataFromTrophy, type ShareCardData } from './data';

/** A number in the challenge's unit, in the app's language ("12.5 km", "3 sessões"). */
/** How many standings `GET /challenges/:id` sends at most. */
const STANDINGS_SENT = 100;

const inUnit = (objective: QuestObjective) => (n: number) => trMaybe(amount(n, objectiveUnit(objective)));

/** The card for a challenge you finished, from its own screen: the medal, what you reached and where you placed. */
export function shareDataFromChallenge(d: ChallengeDetail, athlete?: ShareCardData['athlete'], shelf?: readonly TrophyChallenge[] | null, today = new Date().toISOString()): ShareCardData {
  const c = d.challenge;
  const me = d.standings.find((s) => s.isMe);
  // The API sends the top 100 only: a place out of a cut list would be wrong, so it shows only when the list is whole.
  const whole = d.standings.length < STANDINGS_SENT;
  const medal = challengeMedal({ id: c.id, title: c.title, description: c.description, kind: c.objective.kind });
  const data = shareDataFromTrophy({ ...medal, unlockedAt: d.myCompletedAt ?? today }, athlete, shelf && shelf.length > 1 ? challengeShelf(shelf, medal) : null);
  return {
    ...data,
    // The XP rides in the tiles, so the card does not show it twice.
    stats: challengeStats({ amount: inUnit(c.objective), progress: d.myProgress, target: c.target, place: me && whole ? { position: me.position, of: d.standings.length } : null, xp: c.rewardXp }),
  };
}

/** The card for a medal in the trophy room: the same card, from what the room knows (no place there). */
export function shareDataFromTrophyChallenge(c: TrophyChallenge, all: readonly TrophyChallenge[], athlete?: ShareCardData['athlete']): ShareCardData {
  const medal = challengeMedal(c);
  return {
    ...shareDataFromTrophy({ ...medal, unlockedAt: c.completedAt }, athlete, all.length > 1 ? challengeShelf(all, medal) : null),
    // The room has no place; the goal comes from the objective.
    stats: c.objective ? challengeStats({ amount: inUnit(c.objective), progress: c.progress, target: (c.objective as { target?: number }).target }) : [],
  };
}
