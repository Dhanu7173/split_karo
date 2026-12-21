import { useQuery } from '@tanstack/react-query'
import { Lock } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Page } from '@/components/common/Page'
import { EmptyState, ErrorState, ListSkeleton, OfflineState, QueryView } from '@/components/common/States'
import { ExpenseForm, type ReceiptChange } from '@/components/expenses/ExpenseForm'
import { useUser } from '@/contexts/AuthContext'
import { useExpense } from '@/hooks/useExpenses'
import { useFreshMembers, useTrip } from '@/hooks/useTrips'
import { toAppError } from '@/lib/errors'
import { invalidateTripData } from '@/lib/queryClient'
import { saveNewExpense, updateExpense } from '@/services/expenseService'
import { enqueueExpense } from '@/services/offlineQueue'
import { getReceiptUrl, uploadReceipt } from '@/services/storageService'
import type { Expense, ExpensePayload, GroupMember, GroupSummary } from '@/types'

export default function ExpenseFormPage() {
  const { groupId = '', expenseId } = useParams()
  const trip = useTrip(groupId)
  useFreshMembers()
  const back = expenseId ? `/trips/${groupId}/expenses/${expenseId}` : `/trips/${groupId}/expenses`
  const { group, activeMembers } = trip
  // Only the trip and its members are needed here, so do not wait for balances.
  const ready = group && activeMembers.length > 0
  return (
    <Page title={expenseId ? 'Edit expense' : 'Add expense'} back={back} narrow>
      {!ready ? (
        trip.isLoading ? <ListSkeleton /> : trip.error ? <ErrorState error={trip.error} onRetry={trip.refetch} /> : trip.isOfflineMiss ? <OfflineState /> : <EmptyState icon={Lock} title="Trip not found" />
      ) : group.status === 'completed' ? <EmptyState icon={Lock} title="This trip is completed">An admin can reopen it from the trip settings to change expenses.</EmptyState>
        : expenseId ? <EditExpense group={group} members={activeMembers} expenseId={expenseId} back={back} /> : <NewExpense key={group.id} group={group} members={activeMembers} />}
    </Page>
  )
}

type Payload = Omit<ExpensePayload, 'receipt_url'>

function NewExpense({ group, members }: { group: GroupSummary; members: GroupMember[] }) {
  const { id: me } = useUser()
  const navigate = useNavigate()
  // One key for the life of the form: a double tap, a retry and the offline
  // queue all carry it, and the server saves it once.
  const [id] = useState(() => crypto.randomUUID())

  const submit = async (payload: Payload, { file }: ReceiptChange) => {
    const item = { id, groupId: group.id, payload: { ...payload, receipt_url: null }, receipt: file }
    try {
      if (!navigator.onLine) throw toAppError(null)
      await saveNewExpense(item)
      invalidateTripData()
      toast.success('Expense added')
    } catch (e) {
      const error = toAppError(e)
      if (!error.retryable) throw error
      await enqueueExpense({ ...item, userId: me })
      toast('Saved on this device', { description: 'It will sync when you are back online.' })
    }
    await navigate(`/trips/${group.id}/expenses`, { replace: true })
  }
  return <ExpenseForm members={members} me={me} defaultCurrency={group.currency} submitLabel="Add expense" onSubmit={submit} />
}

function EditExpense({ group, members, expenseId, back }: { group: GroupSummary; members: GroupMember[]; expenseId: string; back: string }) {
  const query = useExpense(expenseId)
  return <QueryView query={query}>{query.data && <EditForm key={expenseId} loaded={query.data} group={group} members={members} back={back} />}</QueryView>
}

function EditForm({ loaded, group, members, back }: { loaded: Expense; group: GroupSummary; members: GroupMember[]; back: string }) {
  const { id: me } = useUser()
  const navigate = useNavigate()
  // Keep the version the form was filled from. If someone changes it meanwhile
  // the server refuses this save, rather than overwriting theirs.
  const [expense] = useState(loaded)
  const receipt = useQuery({ queryKey: ['receipt-url', expense.receipt_url], queryFn: () => getReceiptUrl(expense.receipt_url!), enabled: !!expense.receipt_url, staleTime: 300_000 })
  if (expense.created_by !== me) return <EmptyState icon={Lock} title="You cannot edit this">Only the person who added an expense can change it.</EmptyState>

  const submit = async (payload: Payload, { file, keepCurrent }: ReceiptChange) => {
    const receipt_url = file ? await uploadReceipt(group.id, crypto.randomUUID(), file) : keepCurrent ? expense.receipt_url : null
    await updateExpense(expense.id, { ...payload, receipt_url }, expense.updated_at)
    invalidateTripData()
    toast.success('Expense updated')
    await navigate(back, { replace: true })
  }
  return <ExpenseForm members={members} me={me} defaultCurrency={group.currency} expense={expense} currentReceipt={receipt.data} submitLabel="Save changes" onSubmit={submit} />
}
