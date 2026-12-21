import { Section } from '@/components/common/Page'
import { SettlementHistory, SuggestedSettlements } from '@/components/settlements/SettlementLists'
import { netAfterPending } from '@/services/balanceCalculator'
import { simplifyDebts } from '@/services/debtSimplifier'
import { useTripContext } from './TripLayout'

export default function TripSettlementsPage() {
  const { balances, settlements } = useTripContext()
  const pending = settlements.filter((s) => s.status === 'pending')
  return (
    <div className="mx-auto max-w-3xl space-y-8">
      {pending.length > 0 && <Section title="Waiting for confirmation"><SettlementHistory settlements={pending} /></Section>}
      <Section title="Suggested settlements"><SuggestedSettlements payments={simplifyDebts(netAfterPending(balances, settlements))} /></Section>
      <Section title="Payment history"><SettlementHistory settlements={settlements.filter((s) => s.status !== 'pending')} /></Section>
    </div>
  )
}
