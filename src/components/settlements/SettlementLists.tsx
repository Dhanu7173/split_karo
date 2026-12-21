import { ArrowRight, Check, CircleX, Clock, Handshake } from 'lucide-react'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Money } from '@/components/common/Money'
import { EmptyState } from '@/components/common/States'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { useUser } from '@/contexts/AuthContext'
import { useNames, useTripMutation } from '@/hooks/useTrips'
import type { SuggestedPayment } from '@/services/debtSimplifier'
import { respondSettlement } from '@/services/settlementService'
import type { Settlement } from '@/types'
import { formatDate } from '@/utils/dates'
import { toMinor } from '@/utils/money'
import { SettlementDialog } from './SettlementDialog'

type TripNameOf = (groupId: string) => string

function Pair({ from, to }: { from: string; to: string }) {
  const { nameOf, fullNameOf, profileOf } = useNames()
  const avatar = (id: string) => <UserAvatar id={id} name={fullNameOf(id)} url={profileOf(id)?.avatar_url} className="size-9" />
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      {avatar(from)}<ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />{avatar(to)}
      <p className="ml-1 min-w-0 truncate"><span className="font-semibold">{nameOf(from)}</span> to <span className="font-semibold">{nameOf(to) === 'You' ? 'you' : nameOf(to)}</span></p>
    </div>
  )
}

/** The fewest payments that clear every balance. Payments that involve you come first. */
export function SuggestedSettlements({ payments, tripNameOf }: { payments: SuggestedPayment[]; tripNameOf?: TripNameOf }) {
  const { id: me } = useUser()
  if (!payments.length) return <EmptyState icon={Handshake} title="Nothing to settle">Balances are even, or the payments that clear them are waiting for confirmation.</EmptyState>
  const involvesMe = (p: SuggestedPayment) => p.from === me || p.to === me
  return (
    <ul className="surface divide-y">
      {[...payments].sort((a, b) => Number(involvesMe(b)) - Number(involvesMe(a))).map((p) => (
        <li key={`${p.groupId}${p.currency}${p.from}${p.to}`} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
          <div className="min-w-0 flex-1 basis-60"><Pair from={p.from} to={p.to} />{tripNameOf && <p className="mt-1.5 text-sm text-muted-foreground">{tripNameOf(p.groupId)}</p>}</div>
          <Money amount={p.amount} currency={p.currency} className={`text-lg font-semibold ${p.from === me ? 'text-owe' : p.to === me ? 'text-owed' : ''}`} />
          {involvesMe(p) && <SettlementDialog payment={p} trigger={<Button size="sm" variant={p.from === me ? 'default' : 'outline'} className="ml-auto">{p.from === me ? 'Mark as paid' : 'I got paid'}</Button>} />}
        </li>
      ))}
    </ul>
  )
}

const STATUS = {
  pending: { icon: Clock, label: 'Waiting for confirmation', tone: 'text-[#8a5a00]' },
  completed: { icon: Check, label: 'Confirmed', tone: 'text-owed' },
  rejected: { icon: CircleX, label: 'Not received', tone: 'text-owe' },
  cancelled: { icon: CircleX, label: 'Cancelled', tone: 'text-muted-foreground' },
}

export function SettlementHistory({ settlements, tripNameOf }: { settlements: Settlement[]; tripNameOf?: TripNameOf }) {
  const { id: me } = useUser()
  const { nameOf } = useNames()
  const respond = useTripMutation(({ id, action }: { id: string; action: 'confirm' | 'reject' | 'cancel' }) => respondSettlement(id, action))
  if (!settlements.length) return <EmptyState icon={Clock} title="No payments yet">Recorded payments and their status will appear here.</EmptyState>
  return (
    <ul className="surface divide-y">
      {settlements.map((s) => {
        const { icon: Icon, label, tone } = STATUS[s.status]
        return (
          <li key={s.id} className="space-y-3 px-4 py-4 sm:px-5">
            <div className="flex items-center gap-4"><Pair from={s.paid_by} to={s.paid_to} /><Money amount={toMinor(s.amount, s.currency)} currency={s.currency} className="text-lg font-semibold" /></div>
            <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
              <span className={`flex items-center gap-1.5 font-medium ${tone}`}><Icon className="size-4" aria-hidden />{label}</span>
              <span>{s.payment_method === 'cash' ? 'Cash' : 'Online'} · {formatDate(s.payment_date)}{tripNameOf && ` · ${tripNameOf(s.group_id)}`}</span>
              {s.notes && <span className="w-full break-words">{s.notes}</span>}
            </p>
            {s.status === 'pending' && (s.paid_to === me || s.created_by === me) && (
              <div className="flex justify-end gap-2">
                {s.paid_to === me && <>
                  <ConfirmDialog trigger={<Button size="sm" variant="ghost" disabled={respond.isPending}>Not received</Button>} title="Money not received?" description={`${nameOf(s.paid_by)} will be told, and the debt stays open.`} confirm="Not received" onConfirm={() => respond.mutate({ id: s.id, action: 'reject' })} />
                  <Button size="sm" disabled={respond.isPending} onClick={() => respond.mutate({ id: s.id, action: 'confirm' })}><Check /> Confirm received</Button>
                </>}
                {s.created_by === me && s.paid_to !== me && <Button size="sm" variant="ghost" disabled={respond.isPending} onClick={() => respond.mutate({ id: s.id, action: 'cancel' })}>Cancel</Button>}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
