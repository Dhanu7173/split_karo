import { useNavigate } from 'react-router-dom'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Section } from '@/components/common/Page'
import { TripForm } from '@/components/groups/TripForm'
import { Button } from '@/components/ui/button'
import { useTripMutation } from '@/hooks/useTrips'
import { deleteGroup, leaveGroup, updateGroup, type GroupInput } from '@/services/groupService'
import { useTripContext } from './TripLayout'

export default function TripSettingsPage() {
  const { group, balances, activeMembers, settlements } = useTripContext()
  const navigate = useNavigate()
  const isAdmin = group.my_role === 'admin'
  const save = useTripMutation((input: GroupInput) => updateGroup(group.id, input), { success: 'Trip updated' })
  const status = useTripMutation((next: 'active' | 'completed') => updateGroup(group.id, { status: next }), { success: 'Trip updated' })
  const leave = useTripMutation(() => leaveGroup(group.id), { success: 'You left the trip', onSuccess: () => void navigate('/trips', { replace: true }) })
  const remove = useTripMutation(() => deleteGroup(group.id), { success: 'Trip deleted', onSuccess: () => void navigate('/trips', { replace: true }) })
  // The server checks this again; here it saves people a pointless attempt.
  const unsettled = activeMembers.length > 1 && (balances.some((b) => b.net !== 0) || settlements.some((s) => s.status === 'pending'))
  return (
    <div className="mx-auto max-w-2xl space-y-10">
      {isAdmin && (
        <>
          <Section title="Trip details">
            <TripForm key={group.updated_at} submitLabel="Save changes" initial={group} onSubmit={(input) => save.mutateAsync(input).catch(() => undefined)} />
          </Section>
          <Section title={group.status === 'active' ? 'Finish the trip' : 'Reopen the trip'}>
            <p className="text-muted-foreground">{group.status === 'active' ? 'A completed trip stops accepting expenses and new members. You can still settle up, and reopen it at any time.' : 'Reopen it to add or change expenses.'}</p>
            <Button variant="outline" disabled={status.isPending} onClick={() => status.mutate(group.status === 'active' ? 'completed' : 'active')}>{group.status === 'active' ? 'Mark as completed' : 'Reopen trip'}</Button>
          </Section>
        </>
      )}
      <Section title="Leave the trip">
        <p className="text-muted-foreground">You can leave once your balance is settled and no payment is waiting.{isAdmin && ' If you are the only admin, make someone else an admin first.'}</p>
        <ConfirmDialog trigger={<Button variant="destructive" disabled={leave.isPending}>Leave trip</Button>} title={`Leave ${group.name}?`} description="You will no longer see its expenses. You can rejoin with a new invitation." confirm="Leave trip" destructive onConfirm={() => leave.mutate(undefined)} />
      </Section>
      {isAdmin && (
        <Section title="Delete the trip">
          <p className="text-muted-foreground">Removes the trip, its expenses, payments and receipts for everyone. This cannot be undone.{unsettled && ' Settle all balances and pending payments first.'}</p>
          <ConfirmDialog trigger={<Button variant="destructive" disabled={unsettled || remove.isPending}>{remove.isPending ? 'Deleting…' : 'Delete trip'}</Button>} title={`Delete ${group.name}?`} description={activeMembers.length > 1 ? `All ${activeMembers.length} members lose access to its expenses and history. Export a CSV from Analytics first if you want a copy.` : 'Its expenses and history are gone for good.'} confirm="Delete trip" destructive typeToConfirm={group.name} onConfirm={() => remove.mutate(undefined)} />
        </Section>
      )}
    </div>
  )
}
