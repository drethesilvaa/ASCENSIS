import { create } from 'zustand';

interface TutorialState {
  open: boolean;
  /**
   * True once the first-run tutorial is out of the way on this launch: it was
   * finished, or it was not needed. The permissions sheet waits for this so
   * the two never open on top of each other.
   */
  settled: boolean;
  /** The introduction's last page took the permission choices, so the sheet has nothing left to ask. */
  permissionsAnswered: boolean;
  answerPermissions: () => void;
  show: () => void;
  close: () => void;
  settle: () => void;
}

/** Whether the app tutorial is on screen. Opened automatically for new athletes and from Settings → Help. */
export const useTutorial = create<TutorialState>((set) => ({
  open: false,
  settled: false,
  permissionsAnswered: false,
  answerPermissions: () => set({ permissionsAnswered: true }),
  show: () => set({ open: true }),
  close: () => set({ open: false, settled: true }),
  settle: () => set({ settled: true }),
}));
