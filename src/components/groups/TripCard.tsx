import { CalendarDays, MapPin, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { BalanceText, MoneyStack } from '@/components/common/Money'
import { Badge } from '@/components/ui/badge'
import type { Balance, GroupSummary } from '@/types'
import { formatRange } from '@/utils/dates'
import { toMinor } from '@/utils/money'
import { TripCover } from './TripCover'

export const groupTotals = (group: GroupSummary) =>
  Object.fromEntries(Object.entries(group.totals).map(([currency, amount]) => [currency, toMinor(amount, currency)]))

export function TripCard({ group, balances }: { group: GroupSummary; balances: Balance[] }) {
  return (
    <Link to={`/trips/${group.id}`} className="group surface flex flex-col transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative h-28 overflow-hidden rounded-t-2xl">
        <TripCover id={group.id} image={group.cover_image} className="transition duration-500 group-hover:scale-105" />
        <Badge className="absolute top-3 right-3 bg-card text-foreground">{group.status === 'active' ? 'Active' : 'Completed'}</Badge>
      </div>
      <div className="flex-1 space-y-2 px-5 pt-4 pb-5">
        <h3 className="truncate text-lg font-semibold">{group.name}</h3>
        <div className="space-y-1 text-sm text-muted-foreground">
          {group.destination && <p className="flex items-center gap-2"><MapPin className="size-4 shrink-0" aria-hidden /><span className="truncate">{group.destination}</span></p>}
          <p className="flex items-center gap-2"><CalendarDays className="size-4 shrink-0" aria-hidden />{formatRange(group.start_date, group.end_date)}</p>
          <p className="flex items-center gap-2"><Users className="size-4 shrink-0" aria-hidden />{group.member_count} {group.member_count === 1 ? 'member' : 'members'}</p>
        </div>
      </div>
      <div className="perforated flex items-start justify-between gap-3 px-5 py-4 text-sm">
        <BalanceText balances={balances} />
        <span className="text-right"><span className="sr-only">Total spent </span><MoneyStack totals={groupTotals(group)} preferred={group.currency} className="font-semibold" /></span>
      </div>
    </Link>
  )
}
