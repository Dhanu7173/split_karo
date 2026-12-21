import { Receipt, UserPlus } from 'lucide-react'
import { Link } from 'react-router-dom'
import { BalanceText, MoneyStack } from '@/components/common/Money'
import { Section } from '@/components/common/Page'
import { EmptyState, QueryView } from '@/components/common/States'
import { UserAvatar } from '@/components/common/UserAvatar'
import { ExpenseList } from '@/components/expenses/ExpenseRow'
import { PendingExpenses } from '@/components/expenses/PendingExpenses'
import { ActivityList } from '@/components/groups/ActivityList'
import { groupTotals } from '@/components/groups/TripCard'
import { Button } from '@/components/ui/button'
import { useUser } from '@/contexts/AuthContext'
import { useExpenseList } from '@/hooks/useExpenses'
import { useNames } from '@/hooks/useTrips'
import { useTripContext } from './TripLayout'

export default function TripOverviewPage() {
  const { group, activeMembers, balanceMembers, balances, myBalances } = useTripContext()
  const { id: me } = useUser()
  const { nameOf } = useNames()
  const expenses = useExpenseList(group.id, { sort: 'newest' })
  const latest = expenses.data?.pages.flat().slice(0, 5) ?? []
  const more = (to: string, label: string) => <Link to={to} className="text-sm font-semibold text-primary hover:underline">{label}</Link>
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_20rem]">
      <div className="min-w-0 space-y-8">
        <dl className="surface grid grid-cols-2">
          <div className="p-5"><dt className="text-sm text-muted-foreground">Your balance</dt><dd className="mt-1 text-lg"><BalanceText balances={myBalances} /></dd></div>
          <div className="border-l p-5"><dt className="text-sm text-muted-foreground">Total spent</dt><dd className="mt-1 text-lg font-semibold"><MoneyStack totals={groupTotals(group)} preferred={group.currency} /></dd></div>
        </dl>
        {group.description && <p className="whitespace-pre-line text-muted-foreground">{group.description}</p>}
        <PendingExpenses groupId={group.id} />
        <Section title="Latest expenses" action={latest.length > 0 && more('expenses', 'All expenses')}>
          <QueryView query={expenses}>
            {latest.length ? <ExpenseList expenses={latest} nameOf={nameOf} /> : (
              <EmptyState icon={Receipt} title="No expenses yet" action={group.status === 'active' && <Button asChild><Link to="expenses/new">Add the first one</Link></Button>}>Add what someone paid and TripSplit works out who owes whom.</EmptyState>
            )}
          </QueryView>
        </Section>
      </div>
      <div className="min-w-0 space-y-8">
        <Section title="Balances" action={more('settlements', 'Settle up')}>
          <ul className="surface divide-y">
            {balanceMembers.map((m) => (
              <li key={m.id}><Link to={`members/${m.user_id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-accent/60">
                <UserAvatar id={m.user_id} name={m.profile.full_name} url={m.profile.avatar_url} className="size-9" />
                <span className="min-w-0 flex-1 truncate font-medium">{nameOf(m.user_id)}</span>
                <BalanceText balances={balances.filter((b) => b.userId === m.user_id)} person={m.user_id === me ? 'You' : 'They'} className="text-right text-sm" />
              </Link></li>
            ))}
          </ul>
          {activeMembers.length === 1 && <Button asChild variant="outline" className="w-full"><Link to="members"><UserPlus /> Invite friends</Link></Button>}
        </Section>
        <Section title="Activity"><ActivityList groupId={group.id} limit={5} /></Section>
      </div>
    </div>
  )
}
