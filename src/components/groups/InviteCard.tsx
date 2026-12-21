import { Copy, Mail, Share2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { z } from 'zod'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTripMutation } from '@/hooks/useTrips'
import { formatInviteCode, inviteLink, inviteUser, regenerateInviteCode } from '@/services/groupService'
import type { GroupSummary } from '@/types'

export function InviteCard({ group }: { group: GroupSummary }) {
  const [email, setEmail] = useState('')
  const link = inviteLink(group.invite_code)
  const invite = useTripMutation((address: string) => inviteUser(group.id, address), {
    success: 'If they have an account, the invitation is in their notifications',
    onSuccess: () => setEmail(''),
  })
  const reset = useTripMutation(() => regenerateInviteCode(group.id), { success: 'New invite link ready. The old one no longer works' })
  const copy = () => navigator.clipboard.writeText(link).then(() => toast.success('Invite link copied'), () => toast.error('Could not copy. Share the code instead'))
  const share = () => navigator.share({ title: group.name, text: `Join "${group.name}" on TripSplit`, url: link }).catch(() => undefined)

  return (
    <div className="surface">
      <div className="p-5">
        <h2 className="text-lg font-semibold">Invite friends</h2>
        <p className="text-sm text-muted-foreground">Anyone with this link or code can join the trip.</p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button onClick={() => void copy()}><Copy /> Copy link</Button>
          {'share' in navigator && <Button variant="outline" onClick={() => void share()}><Share2 /> Share</Button>}
        </div>
      </div>
      <div className="perforated flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <p className="text-sm text-muted-foreground">Code <span className="ml-1 font-mono text-base font-semibold tracking-wider text-foreground select-all">{formatInviteCode(group.invite_code)}</span></p>
        {group.my_role === 'admin' && <ConfirmDialog trigger={<Button variant="ghost" size="sm">Reset link</Button>} title="Reset the invite link?" description="The current link and code stop working. People already in the trip are not affected." confirm="Reset link" onConfirm={() => reset.mutate(undefined)} />}
      </div>
      <form className="flex gap-2 border-t px-5 py-4" onSubmit={(e) => {
        e.preventDefault()
        if (z.email().safeParse(email.trim()).success) invite.mutate(email.trim())
        else toast.error('Enter a valid email address')
      }}>
        <Input type="email" aria-label="Invite by email" placeholder="Friend’s email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Button type="submit" variant="outline" disabled={invite.isPending}><Mail /> Invite</Button>
      </form>
    </div>
  )
}
