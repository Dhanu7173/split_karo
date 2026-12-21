import { Plus, Receipt, SearchX, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Field, OptionSelect } from '@/components/common/Field'
import { EmptyState, QueryView } from '@/components/common/States'
import { ExpenseList } from '@/components/expenses/ExpenseRow'
import { PendingExpenses } from '@/components/expenses/PendingExpenses'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useUser } from '@/contexts/AuthContext'
import { useExpenseList } from '@/hooks/useExpenses'
import { useNames } from '@/hooks/useTrips'
import { CATEGORIES } from '@/lib/categories'
import { cn } from '@/lib/utils'
import type { ExpenseFilters, ExpenseSort } from '@/services/expenseService'
import { useTripContext } from './TripLayout'

const SORTS = [{ value: 'newest', label: 'Newest first' }, { value: 'oldest', label: 'Oldest first' }, { value: 'highest', label: 'Highest amount' }, { value: 'lowest', label: 'Lowest amount' }]
const ANY = 'any'

export default function TripExpensesPage() {
  const { group, members } = useTripContext()
  const { id: me } = useUser()
  const { nameOf } = useNames()
  const [scope, setScope] = useState<'all' | 'paid' | 'added'>('all')
  const [filters, setFilters] = useState<ExpenseFilters>({ sort: 'newest' })
  const [showFilters, setShowFilters] = useState(false)
  const set = (changes: Partial<ExpenseFilters>) => setFilters((f) => ({ ...f, ...changes }))
  const query = useExpenseList(group.id, { ...filters, paidBy: scope === 'paid' ? me : undefined, addedBy: scope === 'added' ? me : undefined })
  const expenses = query.data?.pages.flat() ?? []
  const extra = [filters.category, filters.member, filters.from, filters.to].filter(Boolean).length
  const reset = () => { setScope('all'); setFilters({ sort: filters.sort }) }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Show" className="flex rounded-xl bg-muted p-1">
          {([['all', 'All'], ['paid', 'Paid by me'], ['added', 'Added by me']] as const).map(([value, label]) => (
            <button key={value} aria-pressed={scope === value} onClick={() => setScope(value)} className={cn('h-9 rounded-lg px-3 text-sm font-semibold text-muted-foreground', scope === value && 'bg-card text-foreground shadow-xs')}>{label}</button>
          ))}
        </div>
        <Button variant="outline" aria-expanded={showFilters} onClick={() => setShowFilters((s) => !s)}><SlidersHorizontal /> Filters{extra > 0 && ` (${extra})`}</Button>
        <div className="min-w-40 flex-1 sm:flex-none"><OptionSelect aria-label="Sort by" value={filters.sort} onChange={(v) => set({ sort: v as ExpenseSort })} options={SORTS} /></div>
        {group.status === 'active' && <Button asChild className="hidden sm:ml-auto sm:inline-flex"><Link to="new"><Plus /> Add expense</Link></Button>}
      </div>
      {showFilters && (
        <div className="surface grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Category">{(p) => <OptionSelect {...p} value={filters.category ?? ANY} onChange={(v) => set({ category: v === ANY ? undefined : v })} options={[{ value: ANY, label: 'Any category' }, ...CATEGORIES]} />}</Field>
          <Field label="Participant">{(p) => <OptionSelect {...p} value={filters.member ?? ANY} onChange={(v) => set({ member: v === ANY ? undefined : v })} options={[{ value: ANY, label: 'Anyone' }, ...members.map((m) => ({ value: m.user_id, label: nameOf(m.user_id) }))]} />}</Field>
          <Field label="From">{(p) => <Input {...p} type="date" value={filters.from ?? ''} max={filters.to} onChange={(e) => set({ from: e.target.value || undefined })} />}</Field>
          <Field label="To">{(p) => <Input {...p} type="date" value={filters.to ?? ''} min={filters.from} onChange={(e) => set({ to: e.target.value || undefined })} />}</Field>
        </div>
      )}
      <PendingExpenses groupId={group.id} />
      <QueryView query={query}>
        {expenses.length > 0 ? <ExpenseList expenses={expenses} nameOf={nameOf} />
          : scope !== 'all' || extra ? <EmptyState icon={SearchX} title="No expenses match" action={<Button variant="outline" onClick={reset}>Clear filters</Button>} />
          : <EmptyState icon={Receipt} title="No expenses yet" action={group.status === 'active' && <Button asChild><Link to="new">Add expense</Link></Button>} />}
        {query.hasNextPage && <Button variant="outline" className="mt-4 w-full" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? 'Loading…' : 'Show more'}</Button>}
      </QueryView>
    </div>
  )
}
