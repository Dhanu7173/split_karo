import { OptionSelect } from '@/components/common/Field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { calculatePayments } from '@/services/expenseCalculator'
import type { GroupMember } from '@/types'

interface Props {
  members: GroupMember[]
  nameOf: (id: string) => string
  amount: number | null
  currency: string
  multiple: boolean
  paidBy: string
  values: Record<string, string | undefined>
  onChange: (changes: { multiple?: boolean; paidBy?: string; values?: Record<string, string | undefined> }) => void
  showError: boolean
}

export function PayerEditor({ members, nameOf, amount, currency, multiple, paidBy, values, onChange, showError }: Props) {
  const result = multiple ? calculatePayments(amount ?? 0, currency, values) : null
  return (
    <fieldset className="min-w-0 space-y-3">
      <div className="flex min-h-6 items-center justify-between gap-3">
        <legend className="float-left text-sm font-medium">Paid by</legend>
        <Label className="font-normal text-muted-foreground"><Switch checked={multiple} onCheckedChange={(on) => onChange({ multiple: on })} />Several people</Label>
      </div>
      {!multiple ? <OptionSelect aria-label="Paid by" value={paidBy} onChange={(v) => onChange({ paidBy: v })} options={members.map((m) => ({ value: m.user_id, label: nameOf(m.user_id) }))} /> : (
        <>
          <div className="surface divide-y">
            {members.map((m) => (
              <label key={m.user_id} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2">
                <span className="truncate">{nameOf(m.user_id)}</span>
                <Input inputMode="decimal" placeholder="0" aria-label={`${nameOf(m.user_id)} paid, in ${currency}`} value={values[m.user_id] ?? ''} onChange={(e) => onChange({ values: { ...values, [m.user_id]: e.target.value } })} className="money h-10 w-28 text-right" />
              </label>
            ))}
          </div>
          {result && !result.ok && (amount || showError) && <p role="status" className={cn('text-sm', showError ? 'text-destructive' : 'text-muted-foreground')}>{result.error}</p>}
        </>
      )}
    </fieldset>
  )
}
