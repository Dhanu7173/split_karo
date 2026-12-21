import { Luggage } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import { Page } from '@/components/common/Page'
import { EmptyState, QueryView } from '@/components/common/States'
import { TripCover } from '@/components/groups/TripCover'
import { Button } from '@/components/ui/button'
import { useGroups } from '@/hooks/useTrips'
import { formatRange } from '@/utils/dates'

/** Where the main "add" button leads outside a trip. Skipped when there is only one choice. */
export default function ChooseTripPage() {
  const groups = useGroups()
  const active = groups.data?.filter((g) => g.status === 'active') ?? []
  if (active.length === 1) return <Navigate to={`/trips/${active[0].id}/expenses/new`} replace />
  return (
    <Page title="Which trip?" narrow>
      <QueryView query={groups}>
        {!active.length ? <EmptyState icon={Luggage} title="No active trips" action={<Button asChild><Link to="/trips/new">Create a trip</Link></Button>}>Expenses belong to a trip, so create one first.</EmptyState> : (
          <ul className="space-y-3">
            {active.map((g) => (
              <li key={g.id}><Link to={`/trips/${g.id}/expenses/new`} className="surface flex items-center gap-4 p-3 hover:bg-accent/60">
                <span className="h-14 w-20 shrink-0 overflow-hidden rounded-lg"><TripCover id={g.id} image={g.cover_image} /></span>
                <span className="min-w-0"><span className="block truncate font-semibold">{g.name}</span><span className="block truncate text-sm text-muted-foreground">{formatRange(g.start_date, g.end_date)}</span></span>
              </Link></li>
            ))}
          </ul>
        )}
      </QueryView>
    </Page>
  )
}
