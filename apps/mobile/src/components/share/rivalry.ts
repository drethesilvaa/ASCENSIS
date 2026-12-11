import type { RivalryDetail } from '@/api/types';
import { formatRivalryScore } from '@/components/game/Rivalry';
import { tr, trMaybe } from '@/lib/i18n';
import type { ShareCardData } from './data';

const round1 = (v: number) => Math.round(v * 10) / 10;

/**
 * The card for a finished rivalry or test duel: both athletes and their final
 * scores, the result and margin, the XP and the head-to-head record. Null until
 * it is settled. Built from what the rivalry screen already shows both sides.
 */
export function shareDataFromRivalry(r: RivalryDetail, athlete?: ShareCardData['athlete']): ShareCardData | null {
  if (r.status !== 'completed' || !r.outcome) return null;
  const duel = r.metric === 'test';
  const score = (v: number) => trMaybe(formatRivalryScore(r, v));
  const gap = score(round1(Math.abs(r.myScore - r.rivalScore)));
  // Neutral wording: the card is posted, so it does not speak to the athlete as the screen does ("you won by").
  const margin = r.outcome === 'won' ? tr('Won by {gap}', { gap }) : r.outcome === 'lost' ? tr('Lost by {gap}', { gap }) : tr('Finished level');
  const measure = trMaybe((duel ? r.testName : r.metricName) ?? r.metricName);
  return {
    kind: 'rivalry',
    // No sport: the shared helpers need a key, as a trophy card's has.
    typeKey: 'rivalry',
    title: measure,
    startedAt: r.endsOn ?? new Date().toISOString(),
    stats: [],
    athlete: athlete ?? null,
    rivalry: {
      outcome: r.outcome,
      duel,
      measure,
      days: r.durationDays,
      me: { name: r.me?.name ?? tr('You'), score: score(r.myScore), value: r.myScore },
      rival: { name: r.rival?.name ?? tr('Your rival'), score: score(r.rivalScore), value: r.rivalScore },
      margin,
      xp: r.xpEarned,
      record: r.headToHead,
    },
  };
}
