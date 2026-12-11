import { create } from 'zustand';
import type { GameEvent } from '@/api/types';

/** Events worth stopping for. Everything else is shown in-line. Losses are shown too, quietly, so a drop is never a mystery. */
const MAJOR = new Set(['level_up', 'rank_up', 'evolved', 'achievement_unlocked', 'class_unlocked', 'class_chosen', 'evolution_available', 'rediscovery_started', 'personal_record', 'belt_promoted', 'challenge_completed', 'rank_revised', 'achievement_removed']);

/** A loss: shown muted, without rays, the success buzz or a rating prompt. */
export const isLoss = (type: string) => type === 'rank_revised' || type === 'achievement_removed';

interface CelebrationState {
  queue: GameEvent[];
  enqueue: (events: GameEvent[]) => void;
  dismiss: () => void;
}

/**
 * Queue of milestone moments (level-ups, rank advancements, evolutions…).
 * Cinematic treatment is reserved for these; routine feedback never blocks the screen.
 */
export const useCelebrations = create<CelebrationState>((set) => ({
  queue: [],
  enqueue: (events) =>
    set((s) => {
      // Reaching a rank also unlocks its achievement (`rank_<rank>`): one moment, not two modals in a row.
      const ranks = new Set([...s.queue, ...events].filter((e) => e.type === 'rank_up').map((e) => `rank_${String(e.payload.to)}`));
      const major = events.filter((e) => MAJOR.has(e.type) && !(e.type === 'achievement_unlocked' && ranks.has(String(e.payload.key))));
      if (major.length === 0) return s;
      // Most significant first: an evolution outranks a level-up, which outranks an achievement.
      const order = ['evolved', 'belt_promoted', 'rank_up', 'level_up', 'evolution_available', 'class_chosen', 'class_unlocked', 'rediscovery_started', 'challenge_completed', 'achievement_unlocked', 'personal_record', 'rank_revised', 'achievement_removed'];
      const sorted = [...s.queue, ...major].sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));
      return { queue: sorted.slice(0, 6) };
    }),
  dismiss: () => set((s) => ({ queue: s.queue.slice(1) })),
}));
