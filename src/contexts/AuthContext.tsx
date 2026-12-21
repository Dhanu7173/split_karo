import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { clearLocalData } from '@/lib/queryClient'
import { supabase } from '@/lib/supabase'

export interface AuthUser {
  id: string
  email: string
}
interface AuthState {
  status: 'loading' | 'signed-in' | 'signed-out'
  user: AuthUser | null
}
const AuthContext = createContext<(AuthState & { signOut: () => Promise<void> }) | null>(null)

// Google and email links report failures in the address they return to. Read it
// at startup, before routing or supabase-js rewrites the address.
const returned = new URLSearchParams(`${window.location.search.slice(1)}&${window.location.hash.slice(1)}`)
let returnError = returned.get('error') && {
  cancelled: returned.get('error') === 'access_denied' && !returned.get('error_code'),
  detail: returned.get('error_description'),
}

const LAST_USER = 'tripsplit:last-user'
function readLastUser(): AuthUser | null {
  try {
    return JSON.parse(localStorage.getItem(LAST_USER) ?? 'null')
  } catch {
    return null
  }
}

// Opened offline, an expired token cannot be refreshed. Trusting the last user
// on this device only unlocks data already stored here; the server still
// checks a real token for everything else.
function initialState(): AuthState {
  const last = readLastUser()
  return !navigator.onLine && last ? { status: 'signed-in', user: last } : { status: 'loading', user: null }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>(initialState)

  useEffect(() => {
    if (!returnError) return
    if (!returnError.cancelled) {
      console.error('Sign-in link failed:', returnError.detail)
      toast.error('Sign-in did not finish', { description: 'The link may have expired or already been used. Please try again.' })
    }
    returnError = null
  }, [])

  useEffect(() => {
    const signedIn = (session: { user: { id: string; email?: string } }) => {
      const user = { id: session.user.id, email: session.user.email ?? '' }
      const last = readLastUser()
      if (last && last.id !== user.id) void clearLocalData()
      localStorage.setItem(LAST_USER, JSON.stringify(user))
      setState((s) => (s.status === 'signed-in' && s.user?.id === user.id ? s : { status: 'signed-in', user }))
    }
    const signedOut = () => {
      localStorage.removeItem(LAST_USER)
      void clearLocalData()
      setState({ status: 'signed-out', user: null })
    }

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) signedIn(session)
      else if (event === 'SIGNED_OUT' || navigator.onLine || !readLastUser()) signedOut()
    })
    const recheck = async () => {
      const { data: current, error } = await supabase.auth.getSession()
      if (current.session) signedIn(current.session)
      else if (!error) signedOut()
    }
    window.addEventListener('online', recheck)
    return () => {
      data.subscription.unsubscribe()
      window.removeEventListener('online', recheck)
    }
  }, [])

  const value = useMemo(() => ({
    ...state,
    // 'local' works offline and leaves other devices signed in.
    signOut: async () => void (await supabase.auth.signOut({ scope: 'local' })),
  }), [state])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}

/** For screens behind the sign-in guard. */
export function useUser(): AuthUser {
  const { user } = useAuth()
  if (!user) throw new Error('useUser must be used on a signed-in screen')
  return user
}
