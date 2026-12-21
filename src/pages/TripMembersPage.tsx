import { EllipsisVertical } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BalanceText, MoneyStack } from '@/components/common/Money'
import { UserAvatar } from '@/components/common/UserAvatar'
import { InviteCard } from '@/components/groups/InviteCard'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { useUser } from '@/contexts/AuthContext'
import { useTripMutation } from '@/hooks/useTrips'
import { totalsByCurrency } from '@/services/balanceCalculator'
import { removeMember, setMemberRole } from '@/services/groupService'
import type { GroupMember } from '@/types'
import { formatDate } from '@/utils/dates'
import { useTripContext } from './TripLayout'

export default function TripMembersPage() {
  const { group, balanceMembers, balances } = useTripContext()
  const { id: me } = useUser()
  const [removing, setRemoving] = useState<GroupMember | null>(null)
  const role = useTripMutation((m: GroupMember) => setMemberRole(group.id, m.user_id, m.role === 'admin' ? 'member' : 'admin'), { success: 'Role updated' })
  const remove = useTripMutation((m: GroupMember) => removeMember(group.id, m.user_id), { success: 'Member removed' })

  return (
    <div className="space-y-6">
      {group.status === 'active' && <InviteCard group={group} />}
      <ul className="grid gap-4 md:grid-cols-2">
        {balanceMembers.map((m) => {
          const own = balances.filter((b) => b.userId === m.user_id)
          const isMe = m.user_id === me
          return (
            <li key={m.id} className="surface">
              <div className="flex items-start gap-3 p-5">
                <UserAvatar id={m.user_id} name={m.profile.full_name} url={m.profile.avatar_url} className="size-12" />
                <div className="min-w-0 flex-1">
                  <Link to={m.user_id} className="font-semibold hover:underline">{m.profile.full_name}{isMe && ' (you)'}</Link>
                  <p className="truncate text-sm text-muted-foreground">{m.profile.email}</p>
                  <p className="text-sm text-muted-foreground">{m.status === 'active' ? `Joined ${formatDate(m.joined_at)}` : 'No longer in this trip'}</p>
                </div>
                {m.role === 'admin' && <Badge variant="secondary">Admin</Badge>}
                {group.my_role === 'admin' && !isMe && m.status === 'active' && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="-mt-2 -mr-3" aria-label={`Manage ${m.profile.full_name}`}><EllipsisVertical /></Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => role.mutate(m)}>{m.role === 'admin' ? 'Make member' : 'Make admin'}</DropdownMenuItem>
                      {m.user_id !== group.created_by && <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(m)}>Remove from trip</DropdownMenuItem>}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
              <dl className="grid grid-cols-3 gap-3 border-t px-5 py-4 text-sm">
                <div><dt className="text-muted-foreground">Paid</dt><dd className="font-semibold"><MoneyStack totals={totalsByCurrency(own, (b) => ({ currency: b.currency, amount: b.totalPaid }))} preferred={group.currency} /></dd></div>
                <div><dt className="text-muted-foreground">Share</dt><dd className="font-semibold"><MoneyStack totals={totalsByCurrency(own, (b) => ({ currency: b.currency, amount: b.totalShare }))} preferred={group.currency} /></dd></div>
                <div><dt className="text-muted-foreground">Balance</dt><dd><BalanceText balances={own} person={isMe ? 'You' : 'They'} /></dd></div>
              </dl>
            </li>
          )
        })}
      </ul>
      <AlertDialog open={!!removing} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.profile.full_name}?</AlertDialogTitle>
            <AlertDialogDescription>They lose access to the trip and the invite link is reset. This only works once their balance is settled.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => removing && remove.mutate(removing)}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
