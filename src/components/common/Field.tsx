import { useId, type ReactNode } from 'react'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CURRENCIES } from '@/lib/currencies'

interface ControlProps { id: string; 'aria-invalid': boolean; 'aria-describedby': string | undefined }

export function Field({ label, error, hint, optional, children }: { label: string; error?: string; hint?: string; optional?: boolean; children: (props: ControlProps) => ReactNode }) {
  const id = useId()
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}{optional && <span className="font-normal text-muted-foreground">(optional)</span>}</Label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': error || hint ? `${id}-note` : undefined })}
      {(error || hint) && <p id={`${id}-note`} className={error ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>{error ?? hint}</p>}
    </div>
  )
}

export function OptionSelect({ value, onChange, options, ...control }: { value: string; onChange: (value: string) => void; options: { value: string; label: string }[]; disabled?: boolean } & Partial<ControlProps> & { 'aria-label'?: string }) {
  const { disabled, ...trigger } = control
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger {...trigger}><SelectValue placeholder="Choose" /></SelectTrigger>
      <SelectContent>{options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
    </Select>
  )
}

export const CURRENCY_OPTIONS = CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} · ${c.name}` }))
