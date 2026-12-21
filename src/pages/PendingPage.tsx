import { CircleCheck } from 'lucide-react'
import { Page } from '@/components/common/Page'
import { EmptyState } from '@/components/common/States'
import { PendingExpenses } from '@/components/expenses/PendingExpenses'
import { Button } from '@/components/ui/button'
import { useSync } from '@/contexts/SyncContext'
import { useOnline } from '@/hooks/useOnline'

export default function PendingPage() {
  const { items, sync } = useSync()
  const online = useOnline()
  return (
    <Page title="Waiting to sync" narrow actions={items.some((i) => i.status === 'pending') && <Button variant="outline" disabled={!online} onClick={sync}>Sync now</Button>}>
      {items.length ? <PendingExpenses /> : <EmptyState icon={CircleCheck} title="Everything is synced">Expenses you add offline wait here until you reconnect.</EmptyState>}
    </Page>
  )
}
