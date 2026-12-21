import type { Balance, Expense, Settlement } from '@/types'
import { toMinor, type Minor } from '@/utils/money'

type ExpenseInput = Pick<Expense, 'group_id' | 'currency' | 'payments' | 'splits'>
type SettlementInput = Pick<Settlement, 'group_id' | 'paid_by' | 'paid_to' | 'amount' | 'currency' | 'status'>

/**
 * Net balance = paid - share + settlements sent - settlements received.
 * Mirrors private.balances() in SQL, which screens use because it does not
 * need every expense downloaded. Reports use this one on the full ledger.
 */
export function calculateBalances(expenses: ExpenseInput[], settlements: SettlementInput[] = []): Balance[] {
  const balances = new Map<string, Balance>()
  const entry = (groupId: string, userId: string, currency: string) => {
    const key = `${groupId}:${userId}:${currency}`
    let balance = balances.get(key)
    if (!balance) {
      balance = { groupId, userId, currency, totalPaid: 0, totalShare: 0, settledOut: 0, settledIn: 0, net: 0 }
      balances.set(key, balance)
    }
    return balance
  }

  for (const e of expenses) {
    for (const p of e.payments) entry(e.group_id, p.user_id, e.currency).totalPaid += toMinor(p.paid_amount, e.currency)
    for (const s of e.splits) entry(e.group_id, s.user_id, e.currency).totalShare += toMinor(s.owed_amount, e.currency)
  }
  for (const s of settlements) {
    if (s.status !== 'completed') continue
    const amount = toMinor(s.amount, s.currency)
    entry(s.group_id, s.paid_by, s.currency).settledOut += amount
    entry(s.group_id, s.paid_to, s.currency).settledIn += amount
  }
  for (const b of balances.values()) b.net = b.totalPaid - b.totalShare + b.settledOut - b.settledIn
  return [...balances.values()]
}

/** Treats unconfirmed payments as done, so the same debt is not suggested twice. */
export function netAfterPending(balances: Balance[], settlements: SettlementInput[]): Balance[] {
  const result = balances.map((b) => ({ ...b }))
  const shift = (groupId: string, userId: string, currency: string, by: Minor) => {
    const b = result.find((x) => x.groupId === groupId && x.userId === userId && x.currency === currency)
    if (b) b.net += by
  }
  for (const s of settlements) {
    if (s.status !== 'pending') continue
    const amount = toMinor(s.amount, s.currency)
    shift(s.group_id, s.paid_by, s.currency, amount)
    shift(s.group_id, s.paid_to, s.currency, -amount)
  }
  return result
}

/** Adds up amounts per currency; currencies are never mixed. */
export function totalsByCurrency<T>(items: T[], pick: (item: T) => { currency: string; amount: Minor }): Record<string, Minor> {
  const totals: Record<string, Minor> = {}
  for (const item of items) {
    const { currency, amount } = pick(item)
    totals[currency] = (totals[currency] ?? 0) + amount
  }
  return totals
}
