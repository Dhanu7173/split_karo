import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { CURRENCY_OPTIONS, Field, OptionSelect } from '@/components/common/Field'
import { ImagePicker } from '@/components/common/ImagePicker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useUser } from '@/contexts/AuthContext'
import { errorMessage } from '@/lib/errors'
import { CURRENCY_CODES } from '@/lib/currencies'
import type { GroupInput } from '@/services/groupService'
import { uploadPublicImage } from '@/services/storageService'

const schema = z.object({
  name: z.string().trim().min(1, 'Give the trip a name').max(80, 'Use at most 80 characters'),
  destination: z.string().trim().max(120, 'Use at most 120 characters'),
  description: z.string().trim().max(1000, 'Use at most 1000 characters'),
  start_date: z.string(),
  end_date: z.string(),
  currency: z.string().refine((c) => CURRENCY_CODES.includes(c), 'Choose a currency'),
}).refine((v) => !v.start_date || !v.end_date || v.end_date >= v.start_date, { path: ['end_date'], message: 'The trip cannot end before it starts' })

export function TripForm({ initial, submitLabel, onSubmit }: { initial: GroupInput; submitLabel: string; onSubmit: (input: GroupInput) => Promise<unknown> }) {
  const user = useUser()
  const [file, setFile] = useState<Blob | null>(null)
  const [cover, setCover] = useState(initial.cover_image)
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { ...initial, start_date: initial.start_date ?? '', end_date: initial.end_date ?? '' } })
  const { errors, isSubmitting } = form.formState

  const submit = form.handleSubmit(async (v) => {
    try {
      const cover_image = file ? await uploadPublicImage('group-images', user.id, file) : cover
      setCover(cover_image)
      setFile(null)
      await onSubmit({ name: v.name, destination: v.destination, description: v.description, currency: v.currency, cover_image, start_date: v.start_date || null, end_date: v.end_date || null })
    } catch (error) {
      toast.error(error instanceof Error && error.message.includes('image') ? error.message : errorMessage(error))
    }
  })

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <ImagePicker label="Add a cover photo" value={file} current={cover} onChange={setFile} onRemove={() => { setFile(null); setCover(null) }} className="h-40" />
      <Field label="Trip name" error={errors.name?.message}>{(p) => <Input {...p} placeholder="Goa with the gang" {...form.register('name')} />}</Field>
      <Field label="Destination" optional error={errors.destination?.message}>{(p) => <Input {...p} placeholder="Goa, India" {...form.register('destination')} />}</Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Starts" optional error={errors.start_date?.message}>{(p) => <Input {...p} type="date" {...form.register('start_date')} />}</Field>
        <Field label="Ends" optional error={errors.end_date?.message}>{(p) => <Input {...p} type="date" {...form.register('end_date')} />}</Field>
      </div>
      <Controller control={form.control} name="currency" render={({ field }) => (
        <Field label="Main currency" error={errors.currency?.message} hint="New expenses start in this currency. You can still add expenses in others.">
          {(p) => <OptionSelect {...p} value={field.value} onChange={field.onChange} options={CURRENCY_OPTIONS} />}
        </Field>
      )} />
      <Field label="Description" optional error={errors.description?.message}>{(p) => <Textarea {...p} {...form.register('description')} />}</Field>
      <Button type="submit" className="w-full sm:w-auto" disabled={isSubmitting}>{isSubmitting ? 'Saving…' : submitLabel}</Button>
    </form>
  )
}
