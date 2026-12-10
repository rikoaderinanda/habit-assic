import { QueryCache, QueryClient, keepPreviousData, useQuery } from "@tanstack/react-query";

import { ApiError, api } from "./api";
import type { MeResponse } from "./types";

export const queryClient: QueryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      // A data request lost its session (expired / deactivated): re-check /api/me, whose guard
      // sends the member to the login page.
      if (error instanceof ApiError && error.isAuth && query.queryKey[0] !== "me") {
        void queryClient.invalidateQueries({ queryKey: ["me"] });
      }
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Keep showing the previous month/page while the next one loads (no layout jump).
      placeholderData: keepPreviousData,
      retry: (count, error) =>
        !(error instanceof ApiError && error.status > 0 && error.status < 500) && count < 2,
    },
  },
});

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => api.get<MeResponse>("/api/me"),
    staleTime: 5 * 60_000,
    retry: false,
    placeholderData: undefined,
  });
}

/** After any report or admin change: every cached view may be affected. */
export const invalidateAll = () =>
  queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "me" });
