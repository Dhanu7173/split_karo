import { CloudOff, RotateCw, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { errorMessage } from '@/lib/errors'

export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-input px-6 py-10 text-center">
      <Icon className="mb-1 size-7 text-primary" strokeWidth={1.75} aria-hidden />
      <p className="font-semibold">{title}</p>
      {children && <p className="max-w-sm text-sm text-muted-foreground">{children}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div role="alert" className="surface flex flex-col items-center gap-2 px-6 py-10 text-center">
      <TriangleAlert className="mb-1 size-7 text-owe" aria-hidden />
      <p className="font-semibold">This did not load</p>
      <p className="max-w-sm text-sm text-muted-foreground">{errorMessage(error)}</p>
      {onRetry && <Button variant="outline" className="mt-3" onClick={onRetry}><RotateCw /> Try again</Button>}
    </div>
  )
}

export const OfflineState = () => (
  <EmptyState icon={CloudOff} title="Not available offline">This has not been opened on this device yet. It will load when you are back online.</EmptyState>
)

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-18 w-full rounded-2xl" />)}
    </div>
  )
}

interface QueryLike { isPending: boolean; fetchStatus: string; error: unknown; data: unknown; refetch: () => unknown }

/** Shows the loading, offline and error states of a query, then its content. */
export function QueryView({ query, children, rows }: { query: QueryLike; children: ReactNode; rows?: number }) {
  if (query.data !== undefined) return children
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  return query.fetchStatus === 'paused' ? <OfflineState /> : <ListSkeleton rows={rows} />
}
