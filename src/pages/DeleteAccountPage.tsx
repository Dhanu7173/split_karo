import { useMutation } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { BalanceText } from '@/components/common/Money'
import { QueryView } from '@/components/common/States'
import { CONTACT_EMAIL, PublicPage } from '@/components/layout/PublicPage'
import { Button } from '@/components/ui/button'
import { useAuth, type AuthUser } from '@/contexts/AuthContext'
import { useBalances, useGroups } from '@/hooks/useTrips'
import { errorMessage } from '@/lib/errors'
import { deleteAccount } from '@/services/profileService'

/** Public, because app stores require a web address that explains deletion. */
export default function DeleteAccountPage() {
  const { status, user } = useAuth()
  return (
    <PublicPage title="Delete your account">
      <div className="space-y-6 leading-relaxed">
        <div>
          <h2 className="font-semibold">What is erased</h2>
          <p className="text-muted-foreground">Your name, email, phone number, photos, notifications and sign-in, and any trip where you are the only member.</p>
        </div>
        <div>
          <h2 className="font-semibold">What stays</h2>
          <p className="text-muted-foreground">Expenses and payments you shared, with their notes and receipts. Your friends still need them, so they are kept under “Deleted user”.</p>
        </div>
        {status === 'signed-out' && (
          <>
            <p>To delete your TripSplit account, sign in and confirm on this page.</p>
            <Button asChild><Link to="/login?next=/delete-account">Sign in to continue</Link></Button>
            {CONTACT_EMAIL && <p className="text-sm text-muted-foreground">Cannot sign in? Write to <a className="underline" href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> from the address you signed up with.</p>}
          </>
        )}
        {user && <Confirm user={user} />}
        <p className="text-sm"><Link to="/privacy" className="text-muted-foreground underline underline-offset-4">Privacy policy</Link></p>
      </div>
    </PublicPage>
  )
}

function Confirm({ user }: { user: AuthUser }) {
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const groups = useGroups()
  const balances = useBalances()
  const open = balances.data?.filter((b) => b.userId === user.id && b.net !== 0) ?? []
  const trips = groups.data?.filter((g) => open.some((b) => b.groupId === g.id)) ?? []
  const remove = useMutation({
    mutationFn: async () => {
      // Fresh, so a trip someone just joined is not treated as yours alone.
      const { data } = await groups.refetch({ throwOnError: true })
      await deleteAccount(user.id, data ?? [])
    },
    networkMode: 'always',
    onSuccess: async () => {
      await signOut()
      toast.success('Your account has been deleted')
      await navigate('/login', { replace: true })
    },
    onError: (error) => toast.error(errorMessage(error)),
  })
  return (
    <QueryView query={groups} rows={1}><QueryView query={balances} rows={1}>
      {trips.length > 0 && (
        <div className="surface p-5">
          <h2 className="font-semibold">You have open balances</h2>
          <p className="text-sm text-muted-foreground">It is fairer to settle these first. If you delete now, you can no longer collect or confirm this money in TripSplit.</p>
          <ul className="mt-3 divide-y border-t">
            {trips.map((g) => <li key={g.id} className="flex justify-between gap-4 py-3"><Link to={`/trips/${g.id}/settlements`} className="min-w-0 truncate font-medium underline-offset-4 hover:underline">{g.name}</Link><BalanceText balances={open.filter((b) => b.groupId === g.id)} className="text-right" /></li>)}
          </ul>
        </div>
      )}
      <p>Signed in as <b>{user.email}</b>. This cannot be undone.</p>
      <div className="flex flex-wrap gap-3">
        <ConfirmDialog trigger={<Button variant="destructive" disabled={remove.isPending}>{remove.isPending ? 'Deleting…' : 'Delete my account'}</Button>} title="Delete your account for good?" description="You will be signed out everywhere and cannot get your account back." confirm="Delete account" destructive typeToConfirm="delete" onConfirm={() => remove.mutate()} />
        <Button asChild variant="outline"><Link to="/profile">Keep my account</Link></Button>
      </div>
    </QueryView></QueryView>
  )
}
