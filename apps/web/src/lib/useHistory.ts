'use client';

import { api } from './api.ts';
import { useData } from './useData.ts';

/** The full history curve. */
export function useHistory() {
  return useData(() => api.history(), 'history');
}

/** Where the index's history begins, once known. */
export function useHistoryStart(): number | undefined {
  return useHistory().data?.data.startsAtMs;
}
