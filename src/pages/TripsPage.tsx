import { Luggage, Plus, Ticket } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Page, Section } from '@/components/common/Page'
import { EmptyState, QueryView } from '@/components/common/States'
import { TripCard } from '@/components/groups/TripCard'
import { Button } from '@/components/ui/button'
import { useUser } from '@/contexts/AuthContext'
import { useBalances, useGroups } from '@/hooks/useTrips'

export default function TripsPage() {
  const { id: me } = useUser()
  const groups = useGroups()
  const { data: balances = [] } = useBalances()
  return (
    <Page title="My trips" actions={<><Button asChild variant="ghost"><Link to="/join"><Ticket /> Join</Link></Button><Button asChild><Link to="/trips/new"><Plus /> New trip</Link></Button></>}>
      <QueryView query={groups}>
        {!groups.data?.length && <EmptyState icon={Luggage} title="No trips yet" action={<Button asChild><Link to="/trips/new">Create a trip</Link></Button>}>Create one, or join a friend’s with their invite code.</EmptyState>}
        <div className="space-y-8">
          {(['active', 'completed'] as const).map((status) => {
            const list = groups.data?.filter((g) => g.status === status) ?? []
            return list.length > 0 && (
              <Section key={status} title={status === 'active' ? 'Active' : 'Completed'}>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((g) => <TripCard key={g.id} group={g} balances={balances.filter((b) => b.groupId === g.id && b.userId === me)} />)}</div>
              </Section>
            )
          })}
        </div>
      </QueryView>
    </Page>
  )
}
