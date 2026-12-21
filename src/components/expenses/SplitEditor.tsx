import { UserAvatar } from '@/components/common/UserAvatar'
import { Money } from '@/components/common/Money'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { calculateSplit } from '@/services/expenseCalculator'
import type { GroupMember, SplitType } from '@/types'

const METHODS: { value: SplitType; label: string }[] = [
  { value: 'equal', label: 'Equally' }, { value: 'exact', label: 'Amounts' }, { value: 'percentage', label: 'Percent' }, { value: 'shares', label: 'Shares' },
]

interface Props {
  members: GroupMember[]
  nameOf: (id: string) => string
  amount: number | null
  currency: string
  type: SplitType
  participants: string[]
  values: Record<string, string | undefined>
  onChange: (changes: { type?: SplitType; participants?: string[]; values?: Record<string, string | undefined> }) => void
  showError: boolean
}

/** Chooses who shares the expense and how, with each person's part shown live. */
export function SplitEditor({ members, nameOf, amount, currency, type, participants, values, onChange, showError }: Props) {
  const result = calculateSplit({ type, amount: amount ?? 0, currency, participants, values })
  const partOf = (id: string) => (result.ok ? result.lines.find((l) => l.userId === id)?.amount : undefined)
  const everyone = participants.length === members.length
  const setType = (next: SplitType) =>
    onChange({ type: next, values: next === 'shares' ? Object.fromEntries(members.map((m) => [m.user_id, '1'])) : {} })

  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="mb-1.5 text-sm font-medium">Split</legend>
      <div role="group" aria-label="Split method" className="grid grid-cols-4 rounded-xl bg-muted p-1">
        {METHODS.map((m) => (
          <button key={m.value} type="button" aria-pressed={type === m.value} onClick={() => setType(m.value)} className={cn('h-10 rounded-lg text-sm font-semibold text-muted-foreground', type === m.value && 'bg-card text-foreground shadow-xs')}>{m.label}</button>
        ))}
      </div>
      <div className="surface divide-y">
        <label className="flex h-12 items-center gap-3 px-4 text-sm font-medium">
          <Checkbox checked={everyone ? true : participants.length ? 'indeterminate' : false} onCheckedChange={() => onChange({ participants: everyone ? [] : members.map((m) => m.user_id) })} />Everyone
        </label>
        {members.map((m) => {
          const checked = participants.includes(m.user_id)
          const part = partOf(m.user_id)
          const name = nameOf(m.user_id)
          return (
            <div key={m.user_id} className="flex min-h-14 items-center gap-3 px-4 py-2">
              <label className="flex min-w-0 flex-1 items-center gap-3 self-stretch">
                <Checkbox checked={checked} onCheckedChange={() => onChange({ participants: checked ? participants.filter((p) => p !== m.user_id) : [...participants, m.user_id] })} />
                <UserAvatar id={m.user_id} name={m.profile.full_name} url={m.profile.avatar_url} className={cn('size-8', type !== 'equal' && 'max-sm:hidden')} />
                <span className={cn('truncate', !checked && 'text-muted-foreground')}>{name}</span>
              </label>
              {checked && type !== 'exact' && part !== undefined && <Money amount={part} currency={currency} className="text-sm text-muted-foreground" />}
              {checked && type !== 'equal' && (
                <div className="flex items-center gap-1.5">
                  <Input inputMode="decimal" aria-label={`${name}: ${type === 'exact' ? `amount in ${currency}` : type === 'percentage' ? 'percentage' : 'shares'}`} value={values[m.user_id] ?? ''} placeholder="0"
                    onChange={(e) => onChange({ values: { ...values, [m.user_id]: e.target.value } })} className={cn('money h-10 text-right', type === 'exact' ? 'w-28' : 'w-19')} />
                  {type === 'percentage' && <span className="text-sm text-muted-foreground">%</span>}
                </div>
              )}
            </div>
          )
        })}
      </div>
      {!result.ok && (amount || showError) && <p role="status" className={cn('text-sm', showError ? 'text-destructive' : 'text-muted-foreground')}>{result.error}</p>}
    </fieldset>
  )
}
