import { cn } from '@/lib/utils'
import type { Balance } from '@/types'
import { formatMoney } from '@/utils/money'

export function Money({ amount, currency, className }: { amount: number; currency: string; className?: string }) {
  return <span className={cn('money whitespace-nowrap', className)}>{formatMoney(amount, currency)}</span>
}

/** "You are owed ₹2,000", one line per currency; "Settled up" when nothing is open. */
export function BalanceText({ balances, person = 'You', className }: { balances: Pick<Balance, 'currency' | 'net'>[]; person?: string; className?: string }) {
  const open = balances.filter((b) => b.net !== 0)
  if (!open.length) return <span className={cn('font-medium text-muted-foreground', className)}>Settled up</span>
  const you = person === 'You'
  return (
    <span className={cn('flex flex-col', className)}>
      {open.map((b) => (
        <span key={b.currency} className={b.net > 0 ? 'text-owed' : 'text-owe'}>
          {b.net > 0 ? (you ? 'You are owed' : 'Is owed') : you ? 'You owe' : 'Owes'}{' '}
          <Money amount={Math.abs(b.net)} currency={b.currency} className="font-semibold" />
        </span>
      ))}
    </span>
  )
}

/** Totals in several currencies, the preferred one first and largest. */
export function MoneyStack({ totals, preferred, className }: { totals: Record<string, number>; preferred: string; className?: string }) {
  const entries = Object.entries(totals).filter(([, v]) => v !== 0).sort(([a], [b]) => Number(b === preferred) - Number(a === preferred) || a.localeCompare(b))
  const [first = [preferred, 0] as [string, number], ...rest] = entries
  return (
    <span className={cn('block', className)}>
      <Money amount={first[1]} currency={first[0]} />
      {rest.map(([currency, amount]) => (
        <span key={currency} className="block text-sm font-medium opacity-75">+ <Money amount={amount} currency={currency} /></span>
      ))}
    </span>
  )
}
