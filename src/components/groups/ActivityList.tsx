import { ScrollText } from 'lucide-react'
import { EmptyState, QueryView } from '@/components/common/States'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { useUser } from '@/contexts/AuthContext'
import { useActivity } from '@/hooks/useExpenses'
import { useNames } from '@/hooks/useTrips'
import { describeActivity } from '@/services/activityService'
import { timeAgo } from '@/utils/dates'

export function ActivityList({ groupId, entityId, limit }: { groupId?: string; entityId?: string; limit?: number }) {
  const query = useActivity({ groupId, entityId })
  const { id: me } = useUser()
  const { nameOf } = useNames()
  const logs = query.data?.pages.flat().slice(0, limit) ?? []
  return (
    <QueryView query={query}>
      {!logs.length ? <EmptyState icon={ScrollText} title="Nothing has happened yet">Expenses, payments and new members are logged here.</EmptyState> : (
        <ul className="surface divide-y">
          {logs.map((log) => (
            <li key={log.id} className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
              <UserAvatar id={log.user_id ?? ''} name={log.actor?.full_name ?? '?'} url={log.actor?.avatar_url} className="size-9" />
              <div className="min-w-0 flex-1">
                <p className="break-words"><span className="font-semibold">{log.user_id === me ? 'You' : (log.actor?.full_name ?? 'Someone')}</span> {describeActivity(log, nameOf)}</p>
                <p className="text-sm text-muted-foreground">{!groupId && !entityId && log.group && `${log.group.name} · `}{timeAgo(log.created_at)}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!limit && query.hasNextPage && <Button variant="outline" className="mt-4 w-full" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>Show older</Button>}
    </QueryView>
  )
}
