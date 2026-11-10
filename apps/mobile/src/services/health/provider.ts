import { NOT_IN_BUILD, type HealthProvider } from './types';

/** Fallback for platforms without a health store (web). iOS and Android have their own files. */
export const healthProvider: HealthProvider = {
  key: null,
  name: 'Health data',
  reads: [],
  availability: async () => ({ available: false, reason: NOT_IN_BUILD }),
  requestPermissions: async () => ({ granted: false, scopes: [] }),
  read: async () => ({ workouts: [], samples: [] }),
};
