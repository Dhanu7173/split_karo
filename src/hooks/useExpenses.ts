import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ACTIVITY_PAGE_SIZE, listActivity } from '@/services/activityService'
import { EXPENSE_PAGE_SIZE, getExpense, listAllExpenses, listExpenses, listRecentExpenses, type ExpenseFilters } from '@/services/expenseService'

export const useExpenseList = (groupId: string, filters: ExpenseFilters) =>
  useInfiniteQuery({
    queryKey: ['expenses', groupId, 'list', filters],
    queryFn: ({ pageParam }) => listExpenses(groupId, filters, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === EXPENSE_PAGE_SIZE ? pages.length : undefined),
  })

export const useLedger = (groupId: string | undefined) =>
  useQuery({ queryKey: ['expenses', groupId, 'all'], queryFn: () => listAllExpenses(groupId!), enabled: !!groupId })

export const useRecentExpenses = () => useQuery({ queryKey: ['expenses', 'recent'], queryFn: () => listRecentExpenses() })

export const useExpense = (id: string) => useQuery({ queryKey: ['expense', id], queryFn: () => getExpense(id) })

export const useActivity = (filter: { groupId?: string; entityId?: string } = {}) =>
  useInfiniteQuery({
    queryKey: ['activity', filter],
    queryFn: ({ pageParam }) => listActivity(filter, pageParam),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === ACTIVITY_PAGE_SIZE ? pages.length : undefined),
  })
