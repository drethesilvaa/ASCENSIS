import { create } from 'zustand';
import type { StrengthSet } from '@ascensis/engine';

interface LiveActivityState {
  startedAt: number | null;
  typeKey: string;
  sets: StrengthSet[];
  chooseType: (typeKey: string) => void;
  begin: () => void;
  setSets: (sets: StrengthSet[]) => void;
  clear: () => void;
}

/** In-memory session state: changing screens must never interrupt a live session. */
export const useLiveActivity = create<LiveActivityState>((set) => ({
  startedAt: null,
  typeKey: 'strength_training',
  sets: [],
  chooseType: (typeKey) => set({ typeKey }),
  begin: () => set({ startedAt: Date.now(), sets: [] }),
  setSets: (sets) => set({ sets }),
  clear: () => set({ startedAt: null, sets: [] }),
}));
