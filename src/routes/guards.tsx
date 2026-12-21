import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom'
import { Logo } from '@/components/layout/AppLayout'
import { useAuth } from '@/contexts/AuthContext'

/** Only same-site paths, so a crafted link cannot send someone elsewhere after sign-in. */
export const safeNext = (next: string | null) => (next && /^\/(?![/\\])/.test(next) ? next : '/')

export function Splash() {
  return <div className="grid min-h-dvh place-items-center" role="status" aria-label="Loading"><Logo className="animate-pulse text-2xl" /></div>
}

export function RequireAuth() {
  const { status } = useAuth()
  const { pathname, search } = useLocation()
  if (status === 'loading') return <Splash />
  if (status === 'signed-out') return <Navigate to={pathname === '/' ? '/login' : `/login?next=${encodeURIComponent(pathname + search)}`} replace />
  return <Outlet />
}

export function RequireGuest() {
  const { status } = useAuth()
  const [params] = useSearchParams()
  if (status === 'loading') return <Splash />
  return status === 'signed-in' ? <Navigate to={safeNext(params.get('next'))} replace /> : <Outlet />
}
