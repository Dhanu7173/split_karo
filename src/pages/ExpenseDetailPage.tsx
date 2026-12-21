import { useQuery } from '@tanstack/react-query'
import { Pencil, Trash2 } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Money } from '@/components/common/Money'
import { Page, Section } from '@/components/common/Page'
import { QueryView } from '@/components/common/States'
import { UserAvatar } from '@/components/common/UserAvatar'
import { CategoryIcon, SPLIT_LABELS } from '@/components/expenses/ExpenseRow'
import { ActivityList } from '@/components/groups/ActivityList'
import { Button } from '@/components/ui/button'
import { useUser } from '@/contexts/AuthContext'
import { useExpense } from '@/hooks/useExpenses'
import { useGroups, useNames, useTripMutation } from '@/hooks/useTrips'
import { categoryLabel } from '@/lib/categories'
import { deleteExpense } from '@/services/expenseService'
import { getReceiptUrl } from '@/services/storageService'
import type { Expense } from '@/types'
import { formatDate, timeAgo } from '@/utils/dates'
import { toMinor } from '@/utils/money'

export default function ExpenseDetailPage() {
  const { groupId = '', expenseId = '' } = useParams()
  const { id: me } = useUser()
  const navigate = useNavigate()
  const query = useExpense(expenseId)
  const group = useGroups().data?.find((g) => g.id === groupId)
  const list = `/trips/${groupId}/expenses`
  const remove = useTripMutation(() => deleteExpense(expenseId), { success: 'Expense deleted', onSuccess: () => void navigate(list, { replace: true }) })
  const canEdit = query.data?.created_by === me && group?.status === 'active'
  return (
    <Page title="Expense" back={list} narrow actions={canEdit && (
      <>
        <ConfirmDialog trigger={<Button variant="ghost" size="icon" aria-label="Delete expense" disabled={remove.isPending}><Trash2 /></Button>} title="Delete this expense?" description="Everyone’s balance is recalculated. The trip’s activity keeps a record of it." confirm="Delete" destructive onConfirm={() => remove.mutate(undefined)} />
        <Button asChild variant="outline"><Link to="edit"><Pencil /> Edit</Link></Button>
      </>
    )}>
      <QueryView query={query}>{query.data && <Details expense={query.data} />}</QueryView>
    </Page>
  )
}

function Details({ expense: e }: { expense: Expense }) {
  const { nameOf, fullNameOf, profileOf } = useNames()
  const receipt = useQuery({ queryKey: ['receipt-url', e.receipt_url], queryFn: () => getReceiptUrl(e.receipt_url!), enabled: !!e.receipt_url, staleTime: 300_000 })
  const person = (id: string, value: number, note?: string) => (
    <li key={id} className="flex items-center gap-3 px-5 py-3">
      <UserAvatar id={id} name={fullNameOf(id)} url={profileOf(id)?.avatar_url} className="size-9" />
      <span className="min-w-0 flex-1 truncate font-medium">{nameOf(id)}{note && <span className="ml-2 text-sm font-normal text-muted-foreground">{note}</span>}</span>
      <Money amount={toMinor(value, e.currency)} currency={e.currency} className="font-semibold" />
    </li>
  )
  return (
    <div className="space-y-8">
      <article className="surface">
        <div className="flex items-start gap-4 p-5">
          <CategoryIcon category={e.category} />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold break-words">{e.title}</h2>
            <p className="font-display text-4xl font-semibold tracking-tight"><Money amount={toMinor(e.amount, e.currency)} currency={e.currency} /></p>
            <p className="mt-2 text-sm text-muted-foreground">{categoryLabel(e.category)} · {formatDate(e.expense_date)}</p>
            <p className="text-sm text-muted-foreground">Added by {nameOf(e.created_by)} {timeAgo(e.created_at)}{e.updated_at !== e.created_at && ` · edited ${timeAgo(e.updated_at)}`}</p>
          </div>
        </div>
        {e.description && <p className="border-t px-5 py-4 break-words whitespace-pre-line">{e.description}</p>}
        <div className="perforated pt-4"><h3 className="px-5 text-sm font-semibold text-muted-foreground">Paid by</h3><ul className="pb-2">{e.payments.map((p) => person(p.user_id, p.paid_amount))}</ul></div>
        <div className="border-t pt-4"><h3 className="px-5 text-sm font-semibold text-muted-foreground">{SPLIT_LABELS[e.split_type]}</h3>
          <ul className="pb-2">{e.splits.map((s) => person(s.user_id, s.owed_amount, s.percentage !== null ? `${s.percentage}%` : s.shares !== null ? `${s.shares} ${s.shares === 1 ? 'share' : 'shares'}` : undefined))}</ul>
        </div>
      </article>
      {e.receipt_url && (
        <Section title="Receipt">
          {receipt.data ? <a href={receipt.data} target="_blank" rel="noreferrer" className="block"><img src={receipt.data} alt={`Receipt for ${e.title}`} className="max-h-96 rounded-2xl border" /></a>
            : <p className="text-sm text-muted-foreground">{receipt.error ? 'The receipt could not be loaded.' : 'Loading…'}</p>}
        </Section>
      )}
      <Section title="History"><ActivityList entityId={e.id} /></Section>
    </div>
  )
}
