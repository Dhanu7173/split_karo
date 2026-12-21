import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import { QueryClient } from '@tanstack/react-query'
import { openDB } from 'idb'
import { AppError } from './errors'

const WEEK = 7 * 24 * 60 * 60 * 1000

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: WEEK,
      retry: (count, error) => (error instanceof AppError ? error.retryable && error.code !== 'session' && count < 2 : count < 1),
    },
  },
})

// Lets the app open offline with the last known trips. IndexedDB is private to
// this origin and wiped on sign-out; nothing financial goes to Cache Storage.
const store = () => openDB('tripsplit-cache', 1, { upgrade: (db) => void db.createObjectStore('kv') })
export const persister = createAsyncStoragePersister({
  key: 'queries',
  storage: {
    getItem: async (key) => (await (await store()).get('kv', key)) ?? null,
    setItem: async (key, value) => void (await (await store()).put('kv', value, key)),
    removeItem: async (key) => (await store()).delete('kv', key),
  },
})
export const persistOptions = {
  persister,
  maxAge: WEEK,
  buster: 'v1',
  dehydrateOptions: {
    shouldDehydrateQuery: (query: { state: { status: string }; queryKey: readonly unknown[] }) =>
      query.state.status === 'success' && query.queryKey[0] !== 'receipt-url',
  },
}

export async function clearLocalData() {
  queryClient.clear()
  await persister.removeClient()
}

/** Everything derived from expenses, payments and membership. */
export function invalidateTripData() {
  for (const key of ['groups', 'members', 'balances', 'settlements', 'expenses', 'expense', 'activity']) {
    void queryClient.invalidateQueries({ queryKey: [key] })
  }
}
