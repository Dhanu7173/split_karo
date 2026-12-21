import { describe, expect, it } from 'vitest'
import { calculateBalances, netAfterPending } from '@/services/balanceCalculator'
import { simplifyDebts } from '@/services/debtSimplifier'

const pool = (nets: Record<string, number>, currency = 'INR') =>
  Object.entries(nets).map(([userId, net]) => ({ groupId: 'g', userId, currency, net }))
const short = (nets: Record<string, number>) => simplifyDebts(pool(nets)).map((p) => `${p.from}>${p.to}:${p.amount}`)

describe('debt simplification', () => {
  it('reduces the Rahul, Amit, Priya chain to two payments', () => {
    // Rahul owes Amit 500, Amit owes Priya 300, Priya owes Rahul 200.
    expect(short({ rahul: -300, amit: 200, priya: 100 })).toEqual(['rahul>amit:200', 'rahul>priya:100'])
  })
  it('drops the middleman and pairs exact matches', () => {
    expect(short({ a: -500, b: 0, c: 500 })).toEqual(['a>c:500'])
    expect(short({ a: -700, b: -300, c: 300, d: 700 })).toHaveLength(2)
  })
  it('has nothing to say when everyone is settled', () => expect(short({ a: 0, b: 0 })).toEqual([]))
  it('never mixes currencies', () => {
    const payments = simplifyDebts([...pool({ a: -5, b: 5 }, 'INR'), ...pool({ a: 5, b: -5 }, 'USD')])
    expect(payments.map((p) => [p.currency, p.from])).toEqual([['INR', 'a'], ['USD', 'b']])
  })
  it('clears every balance in at most n - 1 payments', () => {
    for (let run = 0; run < 300; run++) {
      const n = 2 + (run % 10)
      const nets = Array.from({ length: n - 1 }, () => Math.round((Math.random() - 0.5) * 1e6))
      nets.push(-nets.reduce((a, b) => a + b, 0))
      const input = pool(Object.fromEntries(nets.map((v, i) => [`u${i}`, v])))
      const frozen = structuredClone(input)
      const payments = simplifyDebts(input)
      expect(input).toEqual(frozen)
      expect(payments.length).toBeLessThan(n)
      const left = new Map(input.map((b) => [b.userId, b.net]))
      for (const p of payments) {
        left.set(p.from, left.get(p.from)! + p.amount)
        left.set(p.to, left.get(p.to)! - p.amount)
      }
      expect([...left.values()].every((v) => v === 0)).toBe(true)
    }
  })
})

describe('balances with settlements', () => {
  const dinner = { group_id: 'g', currency: 'INR', payments: [{ user_id: 'r', paid_amount: 3000 }],
    splits: ['r', 'a', 'p'].map((user_id) => ({ user_id, owed_amount: 1000, percentage: null, shares: null })) }
  const payment = { group_id: 'g', paid_by: 'a', paid_to: 'r', amount: 1000, currency: 'INR' }
  const nets = (list: { userId: string; net: number }[]) => Object.fromEntries(list.map((b) => [b.userId, b.net]))

  it('matches the worked example', () => {
    expect(nets(calculateBalances([dinner]))).toEqual({ r: 200000, a: -100000, p: -100000 })
  })
  it('counts only confirmed payments', () => {
    expect(nets(calculateBalances([dinner], [{ ...payment, status: 'pending' }]))).toEqual({ r: 200000, a: -100000, p: -100000 })
    expect(nets(calculateBalances([dinner], [{ ...payment, status: 'completed' }]))).toEqual({ r: 100000, a: 0, p: -100000 })
  })
  it('does not suggest a payment that is already waiting', () => {
    const pending = [{ ...payment, status: 'pending' as const }]
    const suggestions = simplifyDebts(netAfterPending(calculateBalances([dinner], pending), pending))
    expect(suggestions.map((s) => s.from)).toEqual(['p'])
  })
})
