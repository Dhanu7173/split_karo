import { useState, type ReactNode } from 'react'
import { Field } from '@/components/common/Field'
import { Input } from '@/components/ui/input'
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog'

export function ConfirmDialog({ trigger, title, description, confirm, destructive, typeToConfirm, onConfirm }: { trigger: ReactNode; title: string; description: string; confirm: string; destructive?: boolean; /** Text to type first, for things that cannot be undone. */ typeToConfirm?: string; onConfirm: () => void }) {
  const [typed, setTyped] = useState('')
  const matches = !typeToConfirm || typed.trim().toLowerCase() === typeToConfirm.trim().toLowerCase()
  return (
    <AlertDialog onOpenChange={() => setTyped('')}>
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {typeToConfirm && <Field label={`Type "${typeToConfirm}" to confirm`}>{(p) => <Input {...p} autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />}</Field>}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={!matches} onClick={onConfirm} variant={destructive ? 'destructive' : 'default'}>{confirm}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
