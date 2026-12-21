import { MoneyStack } from '@/components/common/Money'
import { totalsByCurrency } from '@/services/balanceCalculator'
import type { Balance, GroupSummary } from '@/types'
import { groupTotals } from '@/components/groups/TripCard'

export function SummaryTiles({ groups, balances, me, preferred }: { groups: GroupSummary[]; balances: Balance[]; me: string; preferred: string }) {
  const active = groups.filter((g) => g.status === 'active')
  const activeIds = new Set(active.map((g) => g.id))
  // Debts count in every trip, finished or not: they still have to be paid.
  const mine = balances.filter((b) => b.userId === me)
  const spent = totalsByCurrency(active.flatMap((g) => Object.entries(groupTotals(g))), ([currency, amount]) => ({ currency, amount }))
  const paid = totalsByCurrency(mine.filter((b) => activeIds.has(b.groupId)), (b) => ({ currency: b.currency, amount: b.totalPaid }))
  const owe = totalsByCurrency(mine.filter((b) => b.net < 0), (b) => ({ currency: b.currency, amount: -b.net }))
  const owed = totalsByCurrency(mine.filter((b) => b.net > 0), (b) => ({ currency: b.currency, amount: b.net }))
  return (
    <div className="surface">
      <dl className="grid grid-cols-2">
        <div className="p-5"><dt className="text-sm text-muted-foreground">You are owed</dt><dd className="mt-1 font-display text-2xl font-semibold text-owed sm:text-3xl"><MoneyStack totals={owed} preferred={preferred} /></dd></div>
        <div className="border-l p-5"><dt className="text-sm text-muted-foreground">You owe</dt><dd className="mt-1 font-display text-2xl font-semibold text-owe sm:text-3xl"><MoneyStack totals={owe} preferred={preferred} /></dd></div>
      </dl>
      <dl className="perforated grid grid-cols-2">
        <div className="p-5"><dt className="text-sm text-muted-foreground">Spent on active trips</dt><dd className="mt-1 text-lg font-semibold"><MoneyStack totals={spent} preferred={preferred} /></dd></div>
        <div className="border-l p-5"><dt className="text-sm text-muted-foreground">Paid by you</dt><dd className="mt-1 text-lg font-semibold"><MoneyStack totals={paid} preferred={preferred} /></dd></div>
      </dl>
    </div>
  )
}
