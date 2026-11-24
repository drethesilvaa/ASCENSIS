import { create } from 'zustand';

export interface Reward {
  id: number;
  xp: number;
  label: string;
}

interface RewardState {
  current: Reward | null;
  show: (xp: number, label: string) => void;
  clear: (id: number) => void;
}

let next = 1;

/**
 * The small "+40 XP" moment after a claim. Routine feedback, so it never
 * blocks the screen: one at a time, and a new claim replaces the last.
 */
export const useRewards = create<RewardState>((set) => ({
  current: null,
  show: (xp, label) => {
    if (!(xp > 0)) return;
    set({ current: { id: next++, xp, label } });
  },
  clear: (id) => set((s) => (s.current?.id === id ? { current: null } : s)),
}));
