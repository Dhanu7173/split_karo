import { UserX } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { BalanceText, Money } from '@/components/common/Money'
import { Page, Section } from '@/components/common/Page'
import { EmptyState, ErrorState, ListSkeleton, OfflineState, QueryView } from '@/components/common/States'
import { UserAvatar } from '@/components/common/UserAvatar'
import { ExpenseList } from '@/components/expenses/ExpenseRow'
import { SettlementHistory, SuggestedSettlements } from '@/components/settlements/SettlementLists'
import { Button } from '@/components/ui/button'
import { useUser } from '@/contexts/AuthContext'
import { useExpenseList } from '@/hooks/useExpenses'
import { useNames, useTrip } from '@/hooks/useTrips'
import { netAfterPending } from '@/services/balanceCalculator'
import { simplifyDebts } from '@/services/debtSimplifier'

export default function MemberBalancePage() {
  const { groupId = '', userId = '' } = useParams()
  const { id: me } = useUser()
  const trip = useTrip(groupId)
  const { nameOf } = useNames()
  const expenses = useExpenseList(groupId, { sort: 'newest', member: userId })
  const back = `/trips/${groupId}/members`
  const member = trip.members.find((m) => m.user_id === userId)

  if (trip.isLoading) return <Page title="Balance" back={back} narrow><ListSkeleton /></Page>
  if (trip.error) return <Page title="Balance" back={back} narrow><ErrorState error={trip.error} onRetry={trip.refetch} /></Page>
  if (trip.isOfflineMiss) return <Page title="Balance" back={back} narrow><OfflineState /></Page>
  if (!member) return <Page title="Balance" back={back} narrow><EmptyState icon={UserX} title="Member not found" /></Page>

  const own = trip.balances.filter((b) => b.userId === userId)
  const payments = simplifyDebts(netAfterPending(trip.balances, trip.settlements)).filter((p) => p.from === userId || p.to === userId)
  const history = trip.settlements.filter((s) => s.paid_by === userId || s.paid_to === userId)
  const list = expenses.data?.pages.flat() ?? []
  return (
    <Page title={userId === me ? 'Your balance' : member.profile.full_name} back={back} narrow>
      <div className="space-y-8">
        <div className="surface">
          <div className="flex items-center gap-4 p-5">
            <UserAvatar id={userId} name={member.profile.full_name} url={member.profile.avatar_url} className="size-14" />
            <div className="min-w-0"><BalanceText balances={own} person={userId === me ? 'You' : 'They'} className="text-lg" /><p className="truncate text-sm text-muted-foreground">{[member.profile.email, member.status !== 'active' && 'No longer in this trip'].filter(Boolean).join(' · ')}</p></div>
          </div>
          {own.map((b) => (
            <dl key={b.currency} className="money space-y-1.5 border-t px-5 py-4 text-sm">
              {([['Paid for expenses', b.totalPaid], ['Share of expenses', -b.totalShare], ['Payments sent', b.settledOut], ['Payments received', -b.settledIn]] as const).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-4"><dt className="text-muted-foreground">{label}</dt><dd><Money amount={value || 0} currency={b.currency} /></dd></div>
              ))}
              <div className="flex justify-between gap-4 border-t pt-2 text-base font-semibold"><dt>Net balance</dt><dd><Money amount={b.net} currency={b.currency} /></dd></div>
            </dl>
          ))}
        </div>
        {payments.length > 0 && <Section title="To settle"><SuggestedSettlements payments={payments} /></Section>}
        <Section title={userId === me ? 'Your expenses' : 'Shared expenses'}>
          <QueryView query={expenses}>
            {list.length ? <ExpenseList expenses={list} nameOf={nameOf} /> : <EmptyState icon={UserX} title="Not on any expense yet" />}
            {expenses.hasNextPage && <Button variant="outline" className="mt-4 w-full" onClick={() => void expenses.fetchNextPage()}>Show more</Button>}
          </QueryView>
        </Section>
        {history.length > 0 && <Section title="Payments"><SettlementHistory settlements={history} /></Section>}
      </div>
    </Page>
  )
}
