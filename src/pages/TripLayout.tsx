import { CalendarDays, MapPin, Settings } from 'lucide-react'
import { NavLink, Outlet, useOutletContext, useParams } from 'react-router-dom'
import { EmptyState, ErrorState, ListSkeleton, OfflineState } from '@/components/common/States'
import { useTitle } from '@/components/common/Page'
import { TripCover } from '@/components/groups/TripCover'
import { Badge } from '@/components/ui/badge'
import { useTrip } from '@/hooks/useTrips'
import { cn } from '@/lib/utils'
import type { GroupSummary } from '@/types'
import { formatRange } from '@/utils/dates'

type TripContext = ReturnType<typeof useTrip> & { group: GroupSummary }
export const useTripContext = () => useOutletContext<TripContext>()

const TABS = [['', 'Overview'], ['expenses', 'Expenses'], ['settlements', 'Settle up'], ['members', 'Members'], ['analytics', 'Analytics']]

export default function TripLayout() {
  const { groupId = '' } = useParams()
  const trip = useTrip(groupId)
  const { group } = trip
  useTitle(group?.name ?? 'Trip')
  if (trip.isLoading) return <div className="mx-auto max-w-5xl"><ListSkeleton /></div>
  if (trip.error) return <ErrorState error={trip.error} onRetry={trip.refetch} />
  if (trip.isOfflineMiss) return <OfflineState />
  if (!group) return <EmptyState icon={MapPin} title="Trip not found">It may have been removed, or you are not a member of it.</EmptyState>
  return (
    <div className="mx-auto max-w-5xl">
      <header className="surface overflow-hidden">
        <div className="h-28 sm:h-36"><TripCover id={group.id} image={group.cover_image} /></div>
        <div className="flex items-start gap-3 p-5">
          <div className="min-w-0 flex-1">
            <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-semibold tracking-tight">{group.name}{group.status === 'completed' && <Badge variant="secondary">Completed</Badge>}</h1>
            <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              {group.destination && <span className="flex items-center gap-1.5"><MapPin className="size-4" aria-hidden />{group.destination}</span>}
              <span className="flex items-center gap-1.5"><CalendarDays className="size-4" aria-hidden />{formatRange(group.start_date, group.end_date)}</span>
            </p>
          </div>
          <NavLink to="settings" aria-label="Trip settings" className="-mt-1 -mr-1 grid size-11 shrink-0 place-items-center rounded-xl hover:bg-accent"><Settings className="size-5" /></NavLink>
        </div>
        <nav aria-label="Trip" className="flex gap-1 overflow-x-auto border-t px-3 [scrollbar-width:none]">
          {TABS.map(([to, label]) => (
            <NavLink key={to} to={to} end className={({ isActive }) => cn('shrink-0 border-b-2 border-transparent px-3 py-3 text-sm font-semibold text-muted-foreground hover:text-foreground', isActive && 'border-primary text-primary')}>{label}</NavLink>
          ))}
        </nav>
      </header>
      <div className="mt-6"><Outlet context={trip} /></div>
    </div>
  )
}
