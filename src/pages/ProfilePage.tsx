import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { Camera, Download, LogOut } from 'lucide-react'
import { Controller, useForm } from 'react-hook-form'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { CURRENCY_OPTIONS, Field, OptionSelect } from '@/components/common/Field'
import { Page, Section } from '@/components/common/Page'
import { QueryView } from '@/components/common/States'
import { UserAvatar } from '@/components/common/UserAvatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/contexts/AuthContext'
import { useSync } from '@/contexts/SyncContext'
import { useInstall } from '@/hooks/useInstall'
import { useProfile } from '@/hooks/useTrips'
import { errorMessage } from '@/lib/errors'
import { invalidateTripData, queryClient } from '@/lib/queryClient'
import { updateProfile } from '@/services/profileService'
import { uploadPublicImage } from '@/services/storageService'
import type { Profile } from '@/types'
import { formatDate } from '@/utils/dates'

const schema = z.object({
  full_name: z.string().trim().min(1, 'Enter your name').max(80, 'Use at most 80 characters'),
  phone: z.string().trim().regex(/^(\+?[\d\s()-]{6,24})?$/, 'Enter a valid phone number'),
  preferred_currency: z.string(),
})

export default function ProfilePage() {
  const query = useProfile()
  const { signOut } = useAuth()
  const { items } = useSync()
  const { install, installed, isIos } = useInstall()
  return (
    <Page title="Profile" narrow>
      <div className="space-y-10">
        <QueryView query={query}>{query.data && <ProfileForm key={query.data.updated_at} profile={query.data} />}</QueryView>
        {!installed && (install || isIos) && (
          <Section title="Install the app">
            <p className="text-muted-foreground">{install ? 'Open TripSplit from your home screen, with or without a signal.' : 'In Safari, tap Share, then "Add to Home Screen".'}</p>
            {install && <Button variant="outline" onClick={() => void install()}><Download /> Install TripSplit</Button>}
          </Section>
        )}
        <div className="flex flex-wrap gap-3 border-t pt-6">
          <Button asChild variant="outline"><Link to="/reset-password">Change password</Link></Button>
          {items.length ? (
            <ConfirmDialog trigger={<Button variant="outline"><LogOut /> Sign out</Button>} title="Sign out with unsynced expenses?" description={`${items.length} not synced yet. They stay on this device and sync when you sign back in here.`} confirm="Sign out" onConfirm={() => void signOut()} />
          ) : <Button variant="outline" onClick={() => void signOut()}><LogOut /> Sign out</Button>}
        </div>
        <p className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <Link to="/privacy" className="font-medium text-primary underline-offset-4 hover:underline">Privacy policy</Link>
          <Link to="/delete-account" className="font-medium text-destructive underline-offset-4 hover:underline">Delete account</Link>
        </p>
      </div>
    </Page>
  )
}

function ProfileForm({ profile }: { profile: Profile }) {
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { full_name: profile.full_name, phone: profile.phone ?? '', preferred_currency: profile.preferred_currency } })
  const { errors, isDirty } = form.formState
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['profile'] })
    invalidateTripData()
  }
  const save = useMutation({
    mutationFn: (v: z.infer<typeof schema>) => updateProfile(profile.id, { ...v, phone: v.phone || null }),
    networkMode: 'always',
    onSuccess: () => { toast.success('Profile saved'); refresh() },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const photo = useMutation({
    mutationFn: async (file: File) => updateProfile(profile.id, { avatar_url: await uploadPublicImage('avatars', profile.id, file) }),
    networkMode: 'always',
    onSuccess: () => { toast.success('Photo updated'); refresh() },
    onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <form noValidate className="space-y-5" onSubmit={form.handleSubmit((v) => save.mutate(v))}>
      <div className="flex items-center gap-4">
        <label className="relative cursor-pointer rounded-full focus-within:ring-3 focus-within:ring-ring/50">
          <input type="file" accept="image/*" className="sr-only" disabled={photo.isPending} onChange={(e) => { const f = e.target.files?.[0]; if (f) photo.mutate(f); e.target.value = '' }} />
          <UserAvatar id={profile.id} name={profile.full_name} url={profile.avatar_url} className="size-20 text-2xl" />
          <span className="absolute -right-1 -bottom-1 grid size-8 place-items-center rounded-full border-2 border-background bg-primary text-primary-foreground"><Camera className="size-4" aria-hidden /><span className="sr-only">Change profile photo</span></span>
        </label>
        <div className="min-w-0"><p className="truncate font-semibold">{profile.email}</p><p className="text-sm text-muted-foreground">Member since {formatDate(profile.created_at)}</p></div>
      </div>
      <Field label="Full name" error={errors.full_name?.message}>{(p) => <Input {...p} autoComplete="name" {...form.register('full_name')} />}</Field>
      <Field label="Phone" optional error={errors.phone?.message} hint="Only you can see this">{(p) => <Input {...p} type="tel" autoComplete="tel" {...form.register('phone')} />}</Field>
      <Controller control={form.control} name="preferred_currency" render={({ field }) => (
        <Field label="Preferred currency" hint="Shown first in totals and used for new trips">{(p) => <OptionSelect {...p} value={field.value} onChange={field.onChange} options={CURRENCY_OPTIONS} />}</Field>
      )} />
      <Button type="submit" disabled={!isDirty || save.isPending}>{save.isPending ? 'Saving…' : 'Save profile'}</Button>
    </form>
  )
}
