import { createClient } from '@supabase/supabase-js'
import { toAppError } from './errors'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
if (!url || !key) throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY (see .env.example).')
export const supabaseUrl = url
export const supabaseKey = key

const REQUEST_TIMEOUT_MS = 30_000

export const supabase = createClient(url, key, {
  global: {
    // Weak mobile signal can leave a request hanging; fail it so the offline queue takes over.
    fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
  },
})

/** Awaits a Supabase call and returns its data, or throws an AppError. */
export async function unwrap<T>(request: PromiseLike<{ data: unknown; error: unknown; status?: number }>): Promise<T> {
  const { data, error, status } = await request
  if (error) throw toAppError(Object.assign({ status }, error, { message: (error as Error).message }))
  return data as T
}

const PAGE = 1000

/** Reads every row; PostgREST returns at most 1000 per request. */
export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = []
  for (;;) {
    const batch = await unwrap<T[]>(page(rows.length, rows.length + PAGE - 1))
    rows.push(...batch)
    if (batch.length < PAGE) return rows
  }
}
