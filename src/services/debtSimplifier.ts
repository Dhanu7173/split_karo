import type { Balance } from '@/types'
import type { Minor } from '@/utils/money'

export interface SuggestedPayment {
  groupId: string
  currency: string
  from: string
  to: string
  amount: Minor
}

/**
 * Turns net balances into a short list of payments. Only reads balances, never
 * expenses. People whose balances cancel exactly are paired first, then the
 * largest debtor pays the largest creditor until everyone is at zero. For n
 * people that is at most n - 1 payments.
 */
export function simplifyDebts(balances: Pick<Balance, 'groupId' | 'userId' | 'currency' | 'net'>[]): SuggestedPayment[] {
  const pools = new Map<string, typeof balances>()
  for (const b of balances) {
    const key = `${b.groupId}:${b.currency}`
    pools.set(key, [...(pools.get(key) ?? []), b])
  }
  return [...pools.values()].flatMap(settlePool)
}

function settlePool(pool: Pick<Balance, 'groupId' | 'userId' | 'currency' | 'net'>[]): SuggestedPayment[] {
  const { groupId, currency } = pool[0]
  const largestFirst = (a: { left: Minor; id: string }, b: { left: Minor; id: string }) => b.left - a.left || a.id.localeCompare(b.id)
  const debtors = pool.filter((b) => b.net < 0).map((b) => ({ id: b.userId, left: -b.net })).sort(largestFirst)
  const creditors = pool.filter((b) => b.net > 0).map((b) => ({ id: b.userId, left: b.net })).sort(largestFirst)
  const payments: SuggestedPayment[] = []

  const pay = (debtor: (typeof debtors)[number], creditor: (typeof creditors)[number]) => {
    const amount = Math.min(debtor.left, creditor.left)
    debtor.left -= amount
    creditor.left -= amount
    payments.push({ groupId, currency, from: debtor.id, to: creditor.id, amount })
  }

  for (const debtor of debtors) {
    const exact = creditors.find((c) => c.left === debtor.left && c.left > 0)
    if (exact) pay(debtor, exact)
  }
  for (;;) {
    const debtor = debtors.filter((d) => d.left > 0).sort(largestFirst)[0]
    const creditor = creditors.filter((c) => c.left > 0).sort(largestFirst)[0]
    if (!debtor || !creditor) return payments
    pay(debtor, creditor)
  }
}
