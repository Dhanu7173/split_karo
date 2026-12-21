interface ErrorLike { message?: string; code?: string; status?: number; statusCode?: string | number }

/** An error whose message can be shown to people as is. */
export class AppError extends Error {
  constructor(message: string, readonly code: string, readonly retryable: boolean) {
    super(message)
    this.name = 'AppError'
  }
}

const NETWORK = /failed to fetch|networkerror|network request failed|load failed|timed out|timeout|aborted/i

/** Turns any Supabase, storage or network failure into an AppError. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error
  const e = (error ?? {}) as ErrorLike
  const code = e.code ?? ''
  const status = Number(e.status ?? e.statusCode ?? 0)
  const message = e.message ?? ''

  if ((!code && NETWORK.test(message)) || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return new AppError('No connection. Check your internet and try again.', 'network', true)
  }
  if (code === 'PGRST301' || code === 'PGRST303' || status === 401) {
    return new AppError('Your session has expired. Please sign in again.', 'session', true)
  }
  if (status >= 500) return new AppError('The server is having trouble. Please try again shortly.', 'server', true)
  if (status === 429 || code.startsWith('over_')) return new AppError('Too many attempts. Wait a little and try again.', 'rate_limit', true)
  // Raised on purpose by our own database functions, written for people.
  if (code === 'P0001' || (code === '42501' && !/permission denied|row-level security/.test(message))) {
    return new AppError(message, code, false)
  }
  if (code === '42501') return new AppError('You do not have permission to do that.', code, false)
  if (code === 'PGRST116') return new AppError('We could not find that, or you no longer have access to it.', 'not_found', false)
  if (code === 'PGRST205' || code === 'PGRST202') {
    return new AppError('The database is not set up yet. Run "supabase db push" to apply the migrations.', code, false)
  }
  if (code === '23514' || code === '22P02' || code === '22007' || code === '23502') {
    return new AppError('Some of the details are not valid. Check them and try again.', code, false)
  }
  const auth: Record<string, string> = {
    invalid_credentials: 'That email and password do not match.',
    email_not_confirmed: 'Confirm your email first. Check your inbox for the link.',
    user_already_exists: 'An account with this email already exists. Try signing in.',
    weak_password: message,
    same_password: 'Choose a password you have not used before.',
  }
  if (auth[code]) return new AppError(auth[code], code, false)
  console.error('Unexpected error', error)
  return new AppError('Something went wrong. Please try again.', code || 'unknown', false)
}

export const errorMessage = (error: unknown) => toAppError(error).message
