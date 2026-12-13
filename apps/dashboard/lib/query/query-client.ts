import { QueryClient } from "@tanstack/react-query"
import { ApiError } from "@/lib/api/errors"

/**
 * Retrying a 4xx just delays the error the user needs to see, and retrying a
 * 401 keeps a signed-out session spinning. Only transient failures are worth a
 * second attempt.
 */
export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: true,
        retry: (attempt, error) => {
          if (error instanceof ApiError) return error.isRetryable && attempt < 2
          return attempt < 2
        },
        retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
      },
      mutations: { retry: false },
    },
  })
}
