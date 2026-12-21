import { Bell, ChartNoAxesColumn, CloudOff, Handshake, House, Luggage, Plus, RefreshCw, ScrollText, UserRound, type LucideIcon } from 'lucide-react'
import { Suspense, useCallback, useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation, useMatch, useNavigate } from 'react-router-dom'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { ListSkeleton } from '@/components/common/States'
import { UserAvatar } from '@/components/common/UserAvatar'
import { useUser } from '@/contexts/AuthContext'
import { SyncProvider, useSync } from '@/contexts/SyncContext'
import { useOnline } from '@/hooks/useOnline'
import { useRealtime } from '@/hooks/useRealtime'
import { useGroups, useMembers, useNotifications, useProfile } from '@/hooks/useTrips'
import { cn } from '@/lib/utils'
import { clearDeletedTripFiles } from '@/services/storageService'

const DESKTOP: [string, string, LucideIcon][] = [
  ['/', 'Dashboard', House], ['/trips', 'My trips', Luggage], ['/settlements', 'Settlements', Handshake],
  ['/analytics', 'Analytics', ChartNoAxesColumn], ['/activity', 'Activity', ScrollText], ['/profile', 'Profile', UserRound],
]

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-2.5 font-display text-xl font-bold tracking-tight', className)}>
      <img src="/favicon.svg" alt="" className="size-8" />TripSplit
    </span>
  )
}

export function AppLayout() {
  return <SyncProvider><Shell /></SyncProvider>
}

function Shell() {
  const user = useUser()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  useRealtime(user.id, useCallback((link: string) => void navigate(link), [navigate]))
  // Loaded here so that adding an expense works offline from any screen.
  useGroups()
  useMembers()
  useEffect(() => {
    if (navigator.onLine) void clearDeletedTripFiles()
  }, [])
  const { data: profile } = useProfile()
  const tripId = useMatch('/trips/:groupId/*')?.params.groupId
  const addPath = tripId && tripId !== 'new' ? `/trips/${tripId}/expenses/new` : '/add'

  return (
    <div className="min-h-dvh lg:pl-60">
      <a href="#main" className="sr-only z-50 rounded-xl bg-card p-3 focus:not-sr-only focus:fixed focus:top-2 focus:left-2">Skip to content</a>
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r bg-card px-3 py-5 lg:flex">
        <Link to="/" className="px-3"><Logo /></Link>
        <Link to={addPath} className="mt-7 flex h-12 items-center justify-center gap-2 rounded-xl bg-marigold font-semibold text-marigold-foreground transition hover:brightness-95"><Plus className="size-5" /> Add expense</Link>
        <nav aria-label="Main" className="mt-5 space-y-1">
          {DESKTOP.map(([to, label, Icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cn('flex h-11 items-center gap-3 rounded-xl px-3 font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground', isActive && 'bg-secondary text-secondary-foreground')}>
              <Icon className="size-5" aria-hidden />{label}
            </NavLink>
          ))}
        </nav>
      </aside>

      <header className="sticky top-0 z-30 border-b bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur lg:border-none">
        <div className="mx-auto flex h-15 max-w-5xl items-center gap-1 px-4 sm:px-6">
          <Link to="/" className="lg:hidden"><Logo className="text-lg" /></Link>
          <div className="flex-1" />
          <SyncStatus />
          <NotificationBell />
          <Link to="/profile" aria-label="Profile" className="ml-1 grid size-11 place-items-center rounded-full">
            <UserAvatar id={user.id} name={profile?.full_name ?? user.email} url={profile?.avatar_url} className="size-9" />
          </Link>
        </div>
      </header>

      <main id="main" className="px-4 pt-5 pb-32 sm:px-6 lg:pb-16">
        <ErrorBoundary resetKey={pathname}>
          <Suspense fallback={<div className="mx-auto max-w-5xl"><ListSkeleton /></div>}><Outlet /></Suspense>
        </ErrorBoundary>
      </main>

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t bg-card pb-safe lg:hidden">
        <div className="mx-auto grid h-16 max-w-lg grid-cols-5 items-center">
          <Tab to="/" label="Home" icon={House} />
          <Tab to="/trips" label="Trips" icon={Luggage} />
          <Link to={addPath} aria-label="Add expense" className="mx-auto -mt-7 grid size-15 place-items-center rounded-full bg-marigold text-marigold-foreground shadow-lg ring-4 ring-card transition active:scale-95"><Plus className="size-7" strokeWidth={2.5} /></Link>
          <Tab to="/activity" label="Activity" icon={ScrollText} />
          <Tab to="/profile" label="Profile" icon={UserRound} />
        </div>
      </nav>
    </div>
  )
}

function Tab({ to, label, icon: Icon }: { to: string; label: string; icon: LucideIcon }) {
  return (
    <NavLink to={to} end={to === '/'} className={({ isActive }) => cn('flex h-full flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground', isActive && 'font-semibold text-primary')}>
      <Icon className="size-5.5" aria-hidden />{label}
    </NavLink>
  )
}

function NotificationBell() {
  const { data } = useNotifications()
  const unread = data?.filter((n) => !n.is_read).length ?? 0
  return (
    <Link to="/notifications" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} className="relative grid size-11 place-items-center rounded-xl hover:bg-accent">
      <Bell className="size-5.5" />
      {unread > 0 && <span className="absolute top-1.5 right-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-marigold px-1 text-[11px] font-bold text-marigold-foreground">{unread > 9 ? '9+' : unread}</span>}
    </Link>
  )
}

function SyncStatus() {
  const online = useOnline()
  const { items } = useSync()
  const failed = items.filter((i) => i.status === 'failed').length
  const waiting = items.length - failed
  if (online && !items.length) return <span role="status" className="sr-only">Online</span>
  const parts = [!online && 'Offline', waiting > 0 && `${waiting} waiting`, failed > 0 && `${failed} failed`].filter(Boolean)
  const Icon = online ? RefreshCw : CloudOff
  const className = cn('flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap sm:px-3 sm:text-sm', failed ? 'bg-[#f9e0d5] text-[#8a300a]' : 'bg-secondary text-secondary-foreground')
  const content = <><Icon className={cn('size-4', online && waiting > 0 && 'animate-spin')} aria-hidden />{parts.join(' · ')}</>
  return items.length ? <Link to="/pending" role="status" className={className}>{content}</Link> : <span role="status" className={className}>{content}</span>
}
