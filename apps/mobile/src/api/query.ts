import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { offerProOnLimit } from '@/lib/proLimit';
import { ApiError } from './client';

export const queryClient = new QueryClient({
  // A free limit (Ascensis Pro) offers Pro wherever it happens.
  queryCache: new QueryCache({ onError: offerProOnLimit }),
  mutationCache: new MutationCache({ onError: offerProOnLimit }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Retry only when the server could not be reached; a 4xx will not get better by asking again.
      retry: (failureCount, error) => error instanceof ApiError && (error.isNetwork || error.status >= 500) && failureCount < 2,
      refetchOnWindowFocus: false,
    },
    mutations: { retry: false },
  },
});
