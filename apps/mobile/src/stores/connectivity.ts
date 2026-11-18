import { create } from 'zustand';

/**
 * Whether the server could be reached on the last attempt (A13). Driven by
 * query results — no extra polling, no native module.
 */
interface ConnectivityState {
  offline: boolean;
  /** When the device went offline, for "showing data from …". */
  since: number | null;
  setOffline: (offline: boolean) => void;
}

export const useConnectivity = create<ConnectivityState>((set, get) => ({
  offline: false,
  since: null,
  setOffline: (offline) => {
    if (offline === get().offline) return;
    set({ offline, since: offline ? Date.now() : null });
  },
}));
