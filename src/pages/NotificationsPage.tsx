import { useMutation } from '@tanstack/react-query'
import { BellOff, Handshake, Receipt, Ticket, Trash2, Users } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Page } from '@/components/common/Page'
import { EmptyState, QueryView } from '@/components/common/States'
import { Button } from '@/components/ui/button'
import { useNotifications } from '@/hooks/useTrips'
import { errorMessage } from '@/lib/errors'
import { queryClient } from '@/lib/queryClient'
import { cn } from '@/lib/utils'
import { markNotificationsRead } from '@/services/activityService'
import type { AppNotification } from '@/types'
import { timeAgo } from '@/utils/dates'

const iconFor = (type: string) => (type.startsWith('expense') ? Receipt : type.startsWith('settlement') ? Handshake : type === 'group_invitation' ? Ticket : type === 'trip_deleted' ? Trash2 : Users)

export default function NotificationsPage() {
  const query = useNotifications()
  const navigate = useNavigate()
  const read = useMutation({
    mutationFn: (id?: string) => markNotificationsRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
    onError: (error) => toast.error(errorMessage(error)),
  })
  const open = (n: AppNotification) => {
    if (!n.is_read) read.mutate(n.id)
    if (n.link) void navigate(n.link)
  }
  return (
    <Page title="Notifications" narrow actions={query.data?.some((n) => !n.is_read) && <Button variant="ghost" disabled={read.isPending} onClick={() => read.mutate(undefined)}>Mark all read</Button>}>
      <QueryView query={query}>
        {!query.data?.length ? <EmptyState icon={BellOff} title="Nothing new">You will hear about new expenses, payments and members here.</EmptyState> : (
          <ul className="surface divide-y overflow-hidden">
            {query.data.map((n) => {
              const Icon = iconFor(n.type)
              return (
                <li key={n.id}><button onClick={() => open(n)} className={cn('flex w-full items-start gap-3 px-4 py-4 text-left hover:bg-accent/60 sm:px-5', !n.is_read && 'bg-[#fdf6e7]')}>
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary"><Icon className="size-5" aria-hidden /></span>
                  <span className="min-w-0 flex-1"><span className="block text-sm text-muted-foreground">{n.title} · {timeAgo(n.created_at)}</span><span className={cn('block break-words', !n.is_read && 'font-semibold')}>{n.message}</span></span>
                  {!n.is_read && <span className="mt-2 size-2.5 shrink-0 rounded-full bg-marigold"><span className="sr-only">Unread</span></span>}
                </button></li>
              )
            })}
          </ul>
        )}
      </QueryView>
    </Page>
  )
}
