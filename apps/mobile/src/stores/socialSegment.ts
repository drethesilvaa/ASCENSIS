import { create } from 'zustand';
import type { SocialSegment } from '@/lib/socialToday';

/** Which Social segment is open. Kept for the session, so leaving the tab and coming back lands where you were. */
export const useSocialSegment = create<{ segment: SocialSegment; setSegment: (segment: SocialSegment) => void }>((set) => ({
  segment: 'friends',
  setSegment: (segment) => set({ segment }),
}));
