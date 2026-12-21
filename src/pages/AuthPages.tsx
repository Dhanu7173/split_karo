import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery } from '@tanstack/react-query'
import { MailCheck } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { z } from 'zod'
import { Field } from '@/components/common/Field'
import { useTitle } from '@/components/common/Page'
import { Logo } from '@/components/layout/AppLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/contexts/AuthContext'
import { errorMessage } from '@/lib/errors'
import { supabase, supabaseKey, supabaseUrl, unwrap } from '@/lib/supabase'
import { safeNext, Splash } from '@/routes/guards'

const email = z.email('Enter a valid email address')
const password = z.string().min(8, 'Use at least 8 characters').max(72, 'Use at most 72 characters')

function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  useTitle(title)
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <aside className="hidden flex-col justify-between bg-primary p-12 text-primary-foreground lg:flex">
        <Logo />
        <SampleTicket />
        <p className="max-w-sm text-primary-foreground/75">Add what you paid, even without a signal. Everyone on the trip sees the same balances.</p>
      </aside>
      <main className="flex flex-col items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm">
          <Logo className="mb-10 lg:hidden" />
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 mb-7 text-muted-foreground">{subtitle}</p>
          {children}
          {footer && <p className="mt-7 text-sm text-muted-foreground">{footer}</p>}
          <p className="mt-4 text-sm"><Link to="/privacy" className="text-muted-foreground underline underline-offset-4">Privacy policy</Link></p>
        </div>
      </main>
    </div>
  )
}

/** Shows the product's idea at a glance: one bill, torn into fair parts. */
function SampleTicket() {
  return (
    <div aria-hidden className="max-w-md -rotate-3 rounded-2xl bg-card text-foreground shadow-2xl">
      <div className="flex items-end justify-between p-6">
        <div><p className="text-sm text-muted-foreground">Dinner for three</p><p className="font-display text-4xl font-semibold">₹3,000</p></div>
        <p className="text-sm text-muted-foreground">Rahul paid</p>
      </div>
      <div className="grid grid-cols-3 divide-x-2 divide-dashed border-t-2 border-dashed text-center">
        {[['Rahul', '+₹2,000', 'text-owed'], ['Amit', '−₹1,000', 'text-owe'], ['Priya', '−₹1,000', 'text-owe']].map(([name, amount, tone]) => (
          <div key={name} className="py-5"><p className="text-sm">{name}</p><p className={`money font-semibold ${tone}`}>{amount}</p></div>
        ))}
      </div>
    </div>
  )
}

/** Google sign-in appears once the provider is enabled in Supabase. */
function GoogleButton({ next }: { next: string }) {
  const { data: enabled } = useQuery({
    queryKey: ['auth-settings'],
    staleTime: 3_600_000,
    queryFn: async () => {
      const response = await fetch(`${supabaseUrl}/auth/v1/settings`, { headers: { apikey: supabaseKey } })
      return Boolean(((await response.json()) as { external?: { google?: boolean } }).external?.google)
    },
  })
  if (!enabled) return null
  const signIn = async () => {
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin + next } })
    if (error) toast.error(errorMessage(error))
  }
  return (
    <>
      <Button type="button" variant="outline" className="w-full" onClick={() => void signIn()}>
        <svg viewBox="0 0 24 24" aria-hidden><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.500h6.500a5.500 5.500 0 0 1-2.400 3.600v3h3.900c2.300-2.100 3.500-5.200 3.500-8.800z" /><path fill="#34A853" d="M12 24c3.200 0 6-1.100 8-2.900l-3.900-3c-1.100.7-2.500 1.200-4.100 1.200-3.100 0-5.800-2.100-6.700-5H1.300v3.100A12 12 0 0 0 12 24z" /><path fill="#FBBC05" d="M5.300 14.300a7.200 7.200 0 0 1 0-4.600V6.600h-4a12 12 0 0 0 0 10.800z" /><path fill="#EA4335" d="M12 4.800c1.800 0 3.300.6 4.600 1.800L20 3.200A12 12 0 0 0 1.300 6.600l4 3.100c.9-2.800 3.600-4.900 6.700-4.900z" /></svg>
        Continue with Google
      </Button>
      <div className="my-5 flex items-center gap-3 text-sm text-muted-foreground before:h-px before:flex-1 before:bg-border after:h-px after:flex-1 after:bg-border">or</div>
    </>
  )
}

function FormError({ message }: { message?: string }) {
  return message ? <p role="alert" className="rounded-xl bg-[#fbe9e7] px-4 py-3 text-sm text-destructive">{message}</p> : null
}

function CheckInbox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="surface p-6">
      <MailCheck className="mb-3 size-7 text-primary" aria-hidden />
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </div>
  )
}

const withNext = (path: string, next: string) => (next === '/' ? path : `${path}?next=${encodeURIComponent(next)}`)

export function LoginPage() {
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const form = useForm({ resolver: zodResolver(z.object({ email, password: z.string().min(1, 'Enter your password') })), defaultValues: { email: '', password: '' } })
  const { errors, isSubmitting } = form.formState
  const submit = form.handleSubmit(async (values) => {
    const { error } = await supabase.auth.signInWithPassword(values)
    if (error) form.setError('root', { message: errorMessage(error) })
  })
  return (
    <AuthShell title="Sign in" subtitle={next.startsWith('/join/') ? 'Sign in to join your friends’ trip.' : 'Pick up where your trip left off.'}
      footer={<>New here? <Link className="font-semibold text-primary underline-offset-4 hover:underline" to={withNext('/register', next)}>Create an account</Link></>}>
      <GoogleButton next={next} />
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Email" error={errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="email" {...form.register('email')} />}</Field>
        <Field label="Password" error={errors.password?.message}>{(p) => <Input {...p} type="password" autoComplete="current-password" {...form.register('password')} />}</Field>
        <div className="text-right text-sm"><Link className="font-medium text-primary underline-offset-4 hover:underline" to="/forgot-password">Forgot password?</Link></div>
        <FormError message={errors.root?.message} />
        <Button type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? 'Signing in…' : 'Sign in'}</Button>
      </form>
    </AuthShell>
  )
}

export function RegisterPage() {
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [sentTo, setSentTo] = useState('')
  const form = useForm({
    resolver: zodResolver(z.object({ full_name: z.string().trim().min(1, 'Enter your name').max(80, 'Use at most 80 characters'), email, password })),
    defaultValues: { full_name: '', email: '', password: '' },
  })
  const { errors, isSubmitting } = form.formState
  const submit = form.handleSubmit(async ({ full_name, ...credentials }) => {
    const { data, error } = await supabase.auth.signUp({ ...credentials, options: { data: { full_name }, emailRedirectTo: window.location.origin + next } })
    if (error) form.setError('root', { message: errorMessage(error) })
    else if (!data.session) setSentTo(credentials.email)
  })
  return (
    <AuthShell title="Create your account" subtitle="Free for you and everyone on the trip."
      footer={<>Already have an account? <Link className="font-semibold text-primary underline-offset-4 hover:underline" to={withNext('/login', next)}>Sign in</Link></>}>
      {sentTo ? (
        <CheckInbox title="Confirm your email">We sent a link to {sentTo}. Open it to finish creating your account. If you already have an account with this address, sign in instead.</CheckInbox>
      ) : (
        <>
          <GoogleButton next={next} />
          <form onSubmit={submit} className="space-y-4" noValidate>
            <Field label="Full name" error={errors.full_name?.message}>{(p) => <Input {...p} autoComplete="name" {...form.register('full_name')} />}</Field>
            <Field label="Email" error={errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="email" {...form.register('email')} />}</Field>
            <Field label="Password" error={errors.password?.message} hint="At least 8 characters">{(p) => <Input {...p} type="password" autoComplete="new-password" {...form.register('password')} />}</Field>
            <FormError message={errors.root?.message} />
            <Button type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? 'Creating account…' : 'Create account'}</Button>
          </form>
        </>
      )}
    </AuthShell>
  )
}

export function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState('')
  const form = useForm({ resolver: zodResolver(z.object({ email })), defaultValues: { email: '' } })
  const { errors, isSubmitting } = form.formState
  const submit = form.handleSubmit(async (values) => {
    const { error } = await supabase.auth.resetPasswordForEmail(values.email, { redirectTo: `${window.location.origin}/reset-password` })
    if (error) form.setError('root', { message: errorMessage(error) })
    else setSentTo(values.email)
  })
  return (
    <AuthShell title="Reset your password" subtitle="We will email you a link to choose a new one."
      footer={<Link className="font-semibold text-primary underline-offset-4 hover:underline" to="/login">Back to sign in</Link>}>
      {sentTo ? <CheckInbox title="Check your inbox">If {sentTo} has an account, a reset link is on its way.</CheckInbox> : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Email" error={errors.email?.message}>{(p) => <Input {...p} type="email" autoComplete="email" {...form.register('email')} />}</Field>
          <FormError message={errors.root?.message} />
          <Button type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? 'Sending…' : 'Send reset link'}</Button>
        </form>
      )}
    </AuthShell>
  )
}

export function ResetPasswordPage() {
  const { status } = useAuth()
  const navigate = useNavigate()
  const form = useForm({
    resolver: zodResolver(z.object({ password, confirm: z.string() }).refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'The passwords do not match' })),
    defaultValues: { password: '', confirm: '' },
  })
  const { errors, isSubmitting } = form.formState
  if (status === 'loading') return <Splash />
  if (status === 'signed-out') {
    return (
      <AuthShell title="This link has expired" subtitle="Reset links work once and only for a short time.">
        <Button asChild className="w-full"><Link to="/forgot-password">Send a new link</Link></Button>
      </AuthShell>
    )
  }
  const submit = form.handleSubmit(async (values) => {
    try {
      await unwrap(supabase.auth.updateUser({ password: values.password }))
      toast.success('Password changed')
      await navigate('/', { replace: true })
    } catch (error) {
      form.setError('root', { message: errorMessage(error) })
    }
  })
  return (
    <AuthShell title="Choose a new password" subtitle="You will stay signed in on this device.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="New password" error={errors.password?.message} hint="At least 8 characters">{(p) => <Input {...p} type="password" autoComplete="new-password" {...form.register('password')} />}</Field>
        <Field label="Repeat password" error={errors.confirm?.message}>{(p) => <Input {...p} type="password" autoComplete="new-password" {...form.register('confirm')} />}</Field>
        <FormError message={errors.root?.message} />
        <Button type="submit" className="w-full" disabled={isSubmitting}>{isSubmitting ? 'Saving…' : 'Save password'}</Button>
      </form>
    </AuthShell>
  )
}
