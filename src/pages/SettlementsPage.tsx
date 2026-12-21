import { Page, Section } from '@/components/common/Page'
import { QueryView } from '@/components/common/States'
import { SettlementHistory, SuggestedSettlements } from '@/components/settlements/SettlementLists'
import { useUser } from '@/contexts/AuthContext'
import { useBalances, useGroups, useSettlements } from '@/hooks/useTrips'
import { netAfterPending } from '@/services/balanceCalculator'
import { simplifyDebts } from '@/services/debtSimplifier'

export default function SettlementsPage() {
  const { id: me } = useUser()
  const { data: groups } = useGroups()
  const balances = useBalances()
  const settlements = useSettlements()
  const tripNameOf = (id: string) => groups?.find((g) => g.id === id)?.name ?? ''
  const mine = settlements.data?.filter((s) => s.paid_by === me || s.paid_to === me) ?? []
  const pending = mine.filter((s) => s.status === 'pending')
  const payments = simplifyDebts(netAfterPending(balances.data ?? [], settlements.data ?? []))
  const owe = payments.filter((p) => p.from === me)
  const owed = payments.filter((p) => p.to === me)
  return (
    <Page title="Settlements" narrow>
      <QueryView query={balances}><QueryView query={settlements}>
        <div className="space-y-8">
          {pending.length > 0 && <Section title="Waiting for confirmation"><SettlementHistory settlements={pending} tripNameOf={tripNameOf} /></Section>}
          {owe.length > 0 && <Section title="You owe"><SuggestedSettlements payments={owe} tripNameOf={tripNameOf} /></Section>}
          {owed.length > 0 && <Section title="You are owed"><SuggestedSettlements payments={owed} tripNameOf={tripNameOf} /></Section>}
          {!owe.length && !owed.length && <SuggestedSettlements payments={[]} />}
          <Section title="History"><SettlementHistory settlements={mine.filter((s) => s.status !== 'pending')} tripNameOf={tripNameOf} /></Section>
        </div>
      </QueryView></QueryView>
    </Page>
  )
}
