import { Luggage, Plus, Receipt } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Page, Section } from '@/components/common/Page'
import { EmptyState, QueryView } from '@/components/common/States'
import { SummaryTiles } from '@/components/dashboard/SummaryTiles'
import { ExpenseList } from '@/components/expenses/ExpenseRow'
import { PendingExpenses } from '@/components/expenses/PendingExpenses'
import { TripCard } from '@/components/groups/TripCard'
import { Button } from '@/components/ui/button'
import { useUser } from '@/contexts/AuthContext'
import { useRecentExpenses } from '@/hooks/useExpenses'
import { useBalances, useGroups, useNames, useProfile } from '@/hooks/useTrips'
import { today } from '@/utils/dates'

export function DashboardPage() {
  const { id: me } = useUser()
  const { data: profile } = useProfile()
  const groups = useGroups()
  const balances = useBalances()
  const recent = useRecentExpenses()
  const { nameOf } = useNames()
  const mine = useMemo(() => balances.data?.filter((b) => b.userId === me) ?? [], [balances.data, me])

  const active = groups.data?.filter((g) => g.status === 'active') ?? []
  const isUpcoming = (g: (typeof active)[number]) => !!g.start_date && g.start_date > today()
  const upcoming = active.filter(isUpcoming).sort((a, b) => a.start_date!.localeCompare(b.start_date!))
  const current = active.filter((g) => !isUpcoming(g))
  const cards = (list: typeof active) => (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((g) => <TripCard key={g.id} group={g} balances={mine.filter((b) => b.groupId === g.id)} />)}</div>
  )
  const firstName = profile?.full_name.split(' ')[0]

  return (
    <Page title={firstName ? `Hi, ${firstName}` : 'Dashboard'} actions={<Button asChild variant="outline"><Link to="/trips/new"><Plus /> New trip</Link></Button>}>
      <QueryView query={groups} rows={3}>
        {groups.data?.length === 0 ? (
          <EmptyState icon={Luggage} title="Start your first trip" action={<div className="flex flex-wrap justify-center gap-2"><Button asChild><Link to="/trips/new">Create a trip</Link></Button><Button asChild variant="outline"><Link to="/join">Join with a code</Link></Button></div>}>
            Create a trip, share the link with your friends, and start adding what you spend.
          </EmptyState>
        ) : (
          <div className="space-y-8">
            <QueryView query={balances} rows={2}><SummaryTiles groups={groups.data ?? []} balances={balances.data ?? []} me={me} preferred={profile?.preferred_currency ?? 'INR'} /></QueryView>
            <PendingExpenses />
            {current.length > 0 && <Section title="Active trips" action={<Link to="/trips" className="text-sm font-semibold text-primary hover:underline">All trips</Link>}>{cards(current)}</Section>}
            {upcoming.length > 0 && <Section title="Upcoming">{cards(upcoming)}</Section>}
            <Section title="Recent expenses">
              <QueryView query={recent}>
                {recent.data?.length ? (
                  <ExpenseList expenses={recent.data} nameOf={nameOf} tripNameOf={(id) => groups.data?.find((g) => g.id === id)?.name ?? ''} />
                ) : <EmptyState icon={Receipt} title="No expenses yet">What you and your friends spend will show up here.</EmptyState>}
              </QueryView>
            </Section>
          </div>
        )}
      </QueryView>
    </Page>
  )
}
