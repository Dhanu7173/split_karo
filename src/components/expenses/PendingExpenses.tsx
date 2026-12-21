import { CircleAlert, Clock, LoaderCircle } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Money } from '@/components/common/Money'
import { Button } from '@/components/ui/button'
import { useSync } from '@/contexts/SyncContext'
import { useOnline } from '@/hooks/useOnline'
import { discardQueued, type QueuedExpense } from '@/services/offlineQueue'
import { toMinor } from '@/utils/money'
import { CategoryIcon } from './ExpenseRow'

const STATUS = {
  pending: { icon: Clock, label: 'Waiting to sync', tone: 'text-muted-foreground' },
  syncing: { icon: LoaderCircle, label: 'Syncing…', tone: 'text-primary' },
  failed: { icon: CircleAlert, label: 'Failed', tone: 'text-owe' },
}

/** Expenses saved on this device that the server does not have yet. Not counted in balances. */
export function PendingExpenses({ groupId }: { groupId?: string }) {
  const { items } = useSync()
  const shown = groupId ? items.filter((i) => i.groupId === groupId) : items
  if (!shown.length) return null
  return (
    <section aria-label="Expenses not synced yet" className="space-y-2">
      <h2 className="text-sm font-semibold">On this device only</h2>
      <ul className="divide-y rounded-2xl border border-dashed border-input bg-card">{shown.map((i) => <Row key={i.id} item={i} />)}</ul>
      <p className="text-sm text-muted-foreground">These join the trip’s balances once they sync.</p>
    </section>
  )
}

function Row({ item }: { item: QueuedExpense }) {
  const { retry } = useSync()
  const online = useOnline()
  const { payload } = item
  // Without a connection nothing is moving, whatever the last attempt recorded.
  const { icon: Icon, label, tone } = STATUS[item.status === 'syncing' && !online ? 'pending' : item.status]
  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3.5">
      <CategoryIcon category={payload.category} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{payload.title}</p>
        <p className={`flex items-center gap-1.5 text-sm ${tone}`}><Icon className={`size-4 shrink-0 ${Icon === LoaderCircle ? 'animate-spin' : ''}`} aria-hidden />{label}{item.error && `: ${item.error}`}</p>
      </div>
      <Money amount={toMinor(payload.amount, payload.currency)} currency={payload.currency} className="font-semibold" />
      {item.status !== 'syncing' && (
        <div className="flex w-full justify-end gap-2">
          <ConfirmDialog trigger={<Button variant="ghost" size="sm">Discard</Button>} title={`Discard "${payload.title}"?`} description="It has not been saved to the trip, so it cannot be recovered." confirm="Discard" destructive
            onConfirm={() => void discardQueued(item.id).then(() => toast('Expense discarded'))} />
          {item.status === 'failed' && <Button size="sm" variant="outline" onClick={() => void retry(item.id)}>Try again</Button>}
        </div>
      )}
    </li>
  )
}
