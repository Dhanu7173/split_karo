import { Link } from 'react-router-dom'
import { Money } from '@/components/common/Money'
import { useUser } from '@/contexts/AuthContext'
import { getCategory } from '@/lib/categories'
import type { Expense, SplitType } from '@/types'
import { formatDay } from '@/utils/dates'
import { toMinor } from '@/utils/money'

export const SPLIT_LABELS: Record<SplitType, string> = { equal: 'Split equally', exact: 'Exact amounts', percentage: 'By percentage', shares: 'By shares' }

export function CategoryIcon({ category }: { category: string }) {
  const { icon: Icon, label } = getCategory(category)
  return <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-secondary text-primary" title={label}><Icon className="size-5" aria-hidden /><span className="sr-only">{label}</span></span>
}

export function ExpenseRow({ expense: e, nameOf, tripName }: { expense: Expense; nameOf: (id: string) => string; tripName?: string }) {
  const { id: me } = useUser()
  const amount = toMinor(e.amount, e.currency)
  const paid = toMinor(e.payments.find((p) => p.user_id === me)?.paid_amount ?? 0, e.currency)
  const share = toMinor(e.splits.find((s) => s.user_id === me)?.owed_amount ?? 0, e.currency)
  const net = paid - share
  const payer = e.payments.length > 1 ? `${nameOf(e.paid_by)} + ${e.payments.length - 1}` : nameOf(e.paid_by)
  const people = e.splits.length === 1 ? `for ${e.splits[0].user_id === me ? 'you' : nameOf(e.splits[0].user_id)}` : `${e.splits.length} people`
  return (
    <li>
      <Link to={`/trips/${e.group_id}/expenses/${e.id}`} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-accent/60 sm:px-5">
        <CategoryIcon category={e.category} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{e.title}</p>
          <p className="truncate text-sm text-muted-foreground">{payer} paid · {tripName ?? formatDay(e.expense_date)}</p>
          {!tripName && (
            <p className="truncate text-xs text-muted-foreground" title={e.splits.map((s) => nameOf(s.user_id)).join(', ')}>
              {SPLIT_LABELS[e.split_type]} · {people}{e.created_by !== e.paid_by && ` · added by ${nameOf(e.created_by)}`}
            </p>
          )}
        </div>
        <div className="shrink-0 text-right">
          <Money amount={amount} currency={e.currency} className="font-semibold" />
          <p className={`text-xs ${net > 0 ? 'text-owed' : net < 0 ? 'text-owe' : 'text-muted-foreground'}`}>
            {net > 0 ? <>you lent <Money amount={net} currency={e.currency} /></> : net < 0 ? <>you owe <Money amount={-net} currency={e.currency} /></> : paid || share ? 'even' : 'not involved'}
          </p>
        </div>
      </Link>
    </li>
  )
}

export function ExpenseList({ expenses, ...rest }: { expenses: Expense[]; nameOf: (id: string) => string; tripNameOf?: (groupId: string) => string }) {
  return (
    <ul className="surface divide-y overflow-hidden">
      {expenses.map((e) => <ExpenseRow key={e.id} expense={e} nameOf={rest.nameOf} tripName={rest.tripNameOf?.(e.group_id)} />)}
    </ul>
  )
}
