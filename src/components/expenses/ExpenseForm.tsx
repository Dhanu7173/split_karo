import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Field, OptionSelect } from '@/components/common/Field'
import { ImagePicker } from '@/components/common/ImagePicker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useNames } from '@/hooks/useTrips'
import { CATEGORIES } from '@/lib/categories'
import { CURRENCY_CODES } from '@/lib/currencies'
import { errorMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { calculatePayments, calculateSplit } from '@/services/expenseCalculator'
import { compressImage } from '@/services/storageService'
import type { Expense, ExpensePayload, GroupMember } from '@/types'
import { today } from '@/utils/dates'
import { parseMoney, toDecimalString, toMinor } from '@/utils/money'
import { PayerEditor } from './PayerEditor'
import { SplitEditor } from './SplitEditor'

const textRecord = z.record(z.string(), z.string().optional())
const schema = z.object({
  title: z.string().trim().min(1, 'What was it for?').max(120, 'Use at most 120 characters'),
  amount: z.string(),
  currency: z.string(),
  category: z.string(),
  expense_date: z.string().min(1, 'Choose a date'),
  description: z.string().trim().max(1000, 'Use at most 1000 characters'),
  multiple: z.boolean(),
  paidBy: z.string(),
  payerValues: textRecord,
  splitType: z.enum(['equal', 'exact', 'percentage', 'shares']),
  participants: z.array(z.string()),
  splitValues: textRecord,
}).superRefine((v, ctx) => {
  const amount = parseMoney(v.amount, v.currency)
  if (amount === null || amount <= 0) {
    ctx.addIssue({ code: 'custom', path: ['amount'], message: amount === null && v.amount ? `Not a valid ${v.currency} amount` : 'Enter an amount greater than zero' })
    return
  }
  const split = calculateSplit({ type: v.splitType, amount, currency: v.currency, participants: v.participants, values: v.splitValues })
  if (!split.ok) ctx.addIssue({ code: 'custom', path: ['participants'], message: split.error })
  if (v.multiple) {
    const payments = calculatePayments(amount, v.currency, v.payerValues)
    if (!payments.ok) ctx.addIssue({ code: 'custom', path: ['paidBy'], message: payments.error })
  }
})
type FormValues = z.infer<typeof schema>

function toFormValues(e: Expense): FormValues {
  const money = (value: number) => toDecimalString(toMinor(value, e.currency), e.currency)
  const byPerson = <T extends { user_id: string }>(rows: T[], text: (row: T) => string) => Object.fromEntries(rows.map((r) => [r.user_id, text(r)]))
  return {
    title: e.title, amount: money(e.amount), currency: e.currency, category: e.category, expense_date: e.expense_date, description: e.description,
    multiple: e.payments.length > 1, paidBy: e.paid_by, payerValues: byPerson(e.payments, (p) => money(p.paid_amount)),
    splitType: e.split_type, participants: e.splits.map((s) => s.user_id),
    splitValues: e.split_type === 'equal' ? {} : byPerson(e.splits, (s) => (e.split_type === 'exact' ? money(s.owed_amount) : String(e.split_type === 'percentage' ? s.percentage : s.shares))),
  }
}

function toPayload(v: FormValues): Omit<ExpensePayload, 'receipt_url'> {
  const amount = parseMoney(v.amount, v.currency)!
  const split = calculateSplit({ type: v.splitType, amount, currency: v.currency, participants: v.participants, values: v.splitValues })
  const payments = v.multiple ? calculatePayments(amount, v.currency, v.payerValues) : { ok: true as const, lines: [{ userId: v.paidBy, amount }] }
  if (!split.ok || !payments.ok) throw new Error('Unreachable: the form was validated')
  const money = (minor: number) => toDecimalString(minor, v.currency)
  return {
    title: v.title, description: v.description, amount: money(amount), currency: v.currency, category: v.category, expense_date: v.expense_date, split_type: v.splitType,
    payments: payments.lines.map((p) => ({ user_id: p.userId, amount: money(p.amount) })),
    splits: split.lines.map((s) => ({ user_id: s.userId, amount: money(s.amount), percentage: s.percentage, shares: s.shares })),
  }
}

export interface ReceiptChange {
  /** A newly picked, already compressed photo. */
  file: Blob | null
  /** Whether the saved receipt should stay. */
  keepCurrent: boolean
}

interface Props {
  members: GroupMember[]
  me: string
  defaultCurrency: string
  expense?: Expense
  currentReceipt?: string
  submitLabel: string
  onSubmit: (payload: Omit<ExpensePayload, 'receipt_url'>, receipt: ReceiptChange) => Promise<void>
}

export function ExpenseForm({ members, me, defaultCurrency, expense, currentReceipt, submitLabel, onSubmit }: Props) {
  const { nameOf } = useNames()
  const [receipt, setReceipt] = useState<ReceiptChange>({ file: null, keepCurrent: true })
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: expense ? toFormValues(expense) : {
      title: '', amount: '', currency: defaultCurrency, category: 'food', expense_date: today(), description: '', multiple: false,
      paidBy: me, payerValues: {}, splitType: 'equal', participants: members.map((m) => m.user_id), splitValues: {},
    },
  })
  const { errors, isSubmitting, isSubmitted } = form.formState
  // Until someone edits the list, a new expense includes every current member,
  // also those who show up while the form is open.
  const [everyone, setEveryone] = useState(!expense)
  const { setValue } = form
  useEffect(() => {
    if (everyone) setValue('participants', members.map((m) => m.user_id))
  }, [everyone, members, setValue])
  const v = useWatch({ control: form.control }) as FormValues
  const amount = parseMoney(v.amount, v.currency)
  const set = <K extends keyof FormValues>(name: K, value: FormValues[K] | undefined) => {
    if (value !== undefined) form.setValue(name, value as never, { shouldValidate: isSubmitted, shouldDirty: true })
  }

  const submit = form.handleSubmit(async (values) => {
    try {
      await onSubmit(toPayload(values), receipt)
    } catch (error) {
      toast.error(errorMessage(error))
    }
  })
  const pickReceipt = async (file: Blob) => {
    try {
      setReceipt({ file: await compressImage(file), keepCurrent: false })
    } catch (error) {
      toast.error((error as Error).message)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      <div className="surface p-5">
        <div className="flex items-end gap-3">
          <div className="min-w-0 flex-1">
            <Field label="Amount" error={errors.amount?.message}>{(p) => <Input {...p} autoFocus={!expense} inputMode="decimal" autoComplete="off" placeholder="0" className="money h-14 border-0 px-0 font-display text-4xl font-semibold shadow-none focus-visible:ring-0 md:text-4xl" {...form.register('amount')} />}</Field>
          </div>
          <Controller control={form.control} name="currency" render={({ field }) => (
            <div className="w-28 shrink-0 pb-1"><OptionSelect aria-label="Currency" value={field.value} onChange={(c) => { field.onChange(c); if (isSubmitted) void form.trigger() }} options={CURRENCY_CODES.map((c) => ({ value: c, label: c }))} /></div>
          )} />
        </div>
        <div className="mt-3 border-t pt-4">
          <Field label="Title" error={errors.title?.message}>{(p) => <Input {...p} autoComplete="off" placeholder="Dinner at the beach shack" {...form.register('title')} />}</Field>
        </div>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Category</legend>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map(({ value, label, icon: Icon }) => (
            <button key={value} type="button" aria-pressed={v.category === value} onClick={() => set('category', value)}
              className={cn('flex h-10 items-center gap-2 rounded-full border bg-card px-3.5 text-sm font-medium transition-colors', v.category === value ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-accent')}>
              <Icon className="size-4" aria-hidden />{label}
            </button>
          ))}
        </div>
      </fieldset>

      <PayerEditor members={members} nameOf={nameOf} amount={amount} currency={v.currency} multiple={v.multiple} paidBy={v.paidBy} values={v.payerValues} showError={!!errors.paidBy}
        onChange={(c) => { set('multiple', c.multiple); set('paidBy', c.paidBy); set('payerValues', c.values) }} />
      <SplitEditor members={members} nameOf={nameOf} amount={amount} currency={v.currency} type={v.splitType} participants={v.participants} values={v.splitValues} showError={!!errors.participants}
        onChange={(c) => { set('splitType', c.type); if (c.participants) setEveryone(false); set('participants', c.participants); set('splitValues', c.values) }} />

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Date" error={errors.expense_date?.message}>{(p) => <Input {...p} type="date" {...form.register('expense_date')} />}</Field>
        <Field label="Notes" optional error={errors.description?.message}>{(p) => <Textarea {...p} {...form.register('description')} />}</Field>
      </div>
      <ImagePicker label="Add a receipt photo" value={receipt.file} current={receipt.keepCurrent ? currentReceipt : null} onChange={(f) => void pickReceipt(f)} onRemove={() => setReceipt({ file: null, keepCurrent: false })} />

      <Button type="submit" className="h-12 w-full text-base" disabled={isSubmitting}>{isSubmitting ? 'Saving…' : submitLabel}</Button>
    </form>
  )
}
