import { zodResolver } from '@hookform/resolvers/zod'
import { useState, type ReactNode } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { Field, OptionSelect } from '@/components/common/Field'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { useUser } from '@/contexts/AuthContext'
import { useNames, useTripMutation } from '@/hooks/useTrips'
import type { SuggestedPayment } from '@/services/debtSimplifier'
import { recordSettlement } from '@/services/settlementService'
import type { PaymentMethod } from '@/types'
import { today } from '@/utils/dates'
import { formatMoney, parseMoney, toDecimalString } from '@/utils/money'

export function SettlementDialog({ payment, trigger }: { payment: SuggestedPayment; trigger: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>{open && <SettlementForm payment={payment} onDone={() => setOpen(false)} />}</DialogContent>
    </Dialog>
  )
}

function SettlementForm({ payment, onDone }: { payment: SuggestedPayment; onDone: () => void }) {
  const { id: me } = useUser()
  const { nameOf, profileOf } = useNames()
  const { currency } = payment
  const receiving = payment.to === me
  const otherDeleted = !!profileOf(receiving ? payment.from : payment.to)?.deleted_at
  // One key per opened dialog: pressing the button twice records one payment.
  const [key] = useState(() => crypto.randomUUID())
  const schema = z.object({
    amount: z.string().superRefine((text, ctx) => {
      const minor = parseMoney(text, currency)
      if (minor === null || minor <= 0) ctx.addIssue({ code: 'custom', message: 'Enter an amount greater than zero' })
      else if (minor > payment.amount) ctx.addIssue({ code: 'custom', message: `At most ${formatMoney(payment.amount, currency)} is outstanding` })
    }),
    method: z.enum(['cash', 'online']),
    date: z.string().min(1, 'Choose a date'),
    notes: z.string().trim().max(500, 'Use at most 500 characters'),
  })
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { amount: toDecimalString(payment.amount, currency), method: 'online' as PaymentMethod, date: today(), notes: '' } })
  const { errors } = form.formState
  const save = useTripMutation(recordSettlement, { success: receiving || otherDeleted ? 'Payment recorded' : `Recorded. Waiting for ${nameOf(payment.to)} to confirm`, onSuccess: onDone })

  return (
    <>
      <DialogHeader>
        <DialogTitle>{receiving ? `Payment from ${nameOf(payment.from)}` : `Payment to ${nameOf(payment.to)}`}</DialogTitle>
        <DialogDescription>
          {otherDeleted ? 'This person deleted their account. Recording this clears the balance straight away.' : receiving ? 'Record this only once you have the money. It updates balances straight away.' : `TripSplit does not move money. Pay first, then record it here; balances change once ${nameOf(payment.to)} confirms.`}
        </DialogDescription>
      </DialogHeader>
      <form noValidate className="space-y-4" onSubmit={form.handleSubmit((v) => save.mutate({
        groupId: payment.groupId, idempotencyKey: key, paidBy: payment.from, paidTo: payment.to, currency,
        amount: toDecimalString(parseMoney(v.amount, currency)!, currency), method: v.method, date: v.date, notes: v.notes,
      }))}>
        <Field label={`Amount (${currency})`} error={errors.amount?.message}>{(p) => <Input {...p} inputMode="decimal" className="money text-lg font-semibold" {...form.register('amount')} />}</Field>
        <div className="grid grid-cols-2 gap-4">
          <Controller control={form.control} name="method" render={({ field }) => (
            <Field label="How">{(p) => <OptionSelect {...p} value={field.value} onChange={field.onChange} options={[{ value: 'online', label: 'Online' }, { value: 'cash', label: 'Cash' }]} />}</Field>
          )} />
          <Field label="Date" error={errors.date?.message}>{(p) => <Input {...p} type="date" {...form.register('date')} />}</Field>
        </div>
        <Field label="Note" optional error={errors.notes?.message}>{(p) => <Input {...p} placeholder="UPI reference, for example" {...form.register('notes')} />}</Field>
        <Button type="submit" className="w-full" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Record payment'}</Button>
      </form>
    </>
  )
}
