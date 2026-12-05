import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AnalyticsSummaryResponse,
  AnalyticsTrendsResponse,
  BudgetDto,
  DashboardRangePreset,
  ExpenseCategoryDto,
  ExpenseDto,
  ImportCommitResponse,
  ImportPreviewResponse,
  PaginatedExpensesResponse,
  PaymentMethod,
  RecurrenceInterval,
  RecurringExpenseTemplateDto,
  UserSettingsDto,
} from '@tracker/shared';
import { apiFetch } from '../../lib/api-client';
import type { ExpenseFormPayload } from '../../components/expenses/ExpenseForm';

export function useHealthQuery() {
  return useQuery({
    queryKey: ['health'],
    queryFn: () =>
      apiFetch<{ status: string; database: 'connected' | 'unavailable'; timestamp: string }>(
        '/api/health',
        { skipAuthRedirect: true }
      ),
    refetchInterval: 30_000,
    retry: 0,
  });
}

export function useCategoriesQuery(includeArchived = false) {
  return useQuery({
    queryKey: ['categories', includeArchived],
    queryFn: () =>
      apiFetch<{ items: ExpenseCategoryDto[] }>(
        `/api/categories?includeArchived=${includeArchived ? 'true' : 'false'}`
      ).then((r) => r.items),
  });
}

export interface ExpensesFilterParams {
  q?: string;
  from?: string;
  to?: string;
  categoryId?: string;
  paymentMethod?: PaymentMethod | '';
  minMinor?: number;
  maxMinor?: number;
  sortBy?: 'expenseDate' | 'amountMinor' | 'itemName' | 'category' | 'paymentMethod';
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export function useExpensesQuery(filters: ExpensesFilterParams) {
  const qs = new URLSearchParams();
  if (filters.q) qs.set('q', filters.q);
  if (filters.from) qs.set('from', filters.from);
  if (filters.to) qs.set('to', filters.to);
  if (filters.categoryId) qs.set('categoryId', filters.categoryId);
  if (filters.paymentMethod) qs.set('paymentMethod', filters.paymentMethod);
  if (filters.minMinor !== undefined) qs.set('minMinor', String(filters.minMinor));
  if (filters.maxMinor !== undefined) qs.set('maxMinor', String(filters.maxMinor));
  if (filters.sortBy) qs.set('sortBy', filters.sortBy);
  if (filters.sortDir) qs.set('sortDir', filters.sortDir);
  if (filters.page) qs.set('page', String(filters.page));
  if (filters.pageSize) qs.set('pageSize', String(filters.pageSize));

  return useQuery({
    queryKey: ['expenses', qs.toString()],
    queryFn: () => apiFetch<PaginatedExpensesResponse>(`/api/expenses?${qs.toString()}`),
  });
}

export function useAnalyticsSummaryQuery(
  preset: DashboardRangePreset,
  from?: string,
  to?: string
) {
  const qs = new URLSearchParams({ preset });
  if (preset === 'custom' && from && to) {
    qs.set('from', from);
    qs.set('to', to);
  }
  return useQuery({
    queryKey: ['analytics', 'summary', qs.toString()],
    queryFn: () => apiFetch<AnalyticsSummaryResponse>(`/api/analytics/summary?${qs.toString()}`),
  });
}

export function useAnalyticsTrendsQuery(
  preset: DashboardRangePreset,
  months: 6 | 12,
  from?: string,
  to?: string
) {
  const qs = new URLSearchParams({ preset, months: String(months) });
  if (preset === 'custom' && from && to) {
    qs.set('from', from);
    qs.set('to', to);
  }
  return useQuery({
    queryKey: ['analytics', 'trends', qs.toString()],
    queryFn: () => apiFetch<AnalyticsTrendsResponse>(`/api/analytics/trends?${qs.toString()}`),
  });
}

export function useBudgetsQuery(month: string) {
  return useQuery({
    queryKey: ['budgets', month],
    queryFn: () =>
      apiFetch<{ month: string; items: BudgetDto[] }>(`/api/budgets?month=${encodeURIComponent(month)}`),
  });
}

export function useRecurringQuery() {
  return useQuery({
    queryKey: ['recurring'],
    queryFn: () => apiFetch<{ items: RecurringExpenseTemplateDto[] }>('/api/recurring').then((r) => r.items),
  });
}

export function useInvalidateFinanceQueries() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['expenses'] });
    void qc.invalidateQueries({ queryKey: ['analytics'] });
    void qc.invalidateQueries({ queryKey: ['budgets'] });
    void qc.invalidateQueries({ queryKey: ['recurring'] });
  };
}

export function useCreateExpenseMutation() {
  const invalidate = useInvalidateFinanceQueries();
  return useMutation({
    mutationFn: (payload: ExpenseFormPayload) =>
      apiFetch<{ item: ExpenseDto }>('/api/expenses', {
        method: 'POST',
        body: JSON.stringify(payload),
      }).then((r) => r.item),
    onSuccess: invalidate,
  });
}

export function useUpdateExpenseMutation() {
  const invalidate = useInvalidateFinanceQueries();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Partial<ExpenseFormPayload> }) =>
      apiFetch<{ item: ExpenseDto }>(`/api/expenses/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }).then((r) => r.item),
    onSuccess: invalidate,
  });
}

export function useDeleteExpenseMutation() {
  const invalidate = useInvalidateFinanceQueries();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ id: string; deletedAt: string }>(`/api/expenses/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: invalidate,
  });
}

export function useRestoreExpenseMutation() {
  const invalidate = useInvalidateFinanceQueries();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ item: ExpenseDto }>(`/api/expenses/${id}/restore`, {
        method: 'POST',
      }).then((r) => r.item),
    onSuccess: invalidate,
  });
}

export function useCategoryMutations() {
  const qc = useQueryClient();
  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ['categories'] });
    void qc.invalidateQueries({ queryKey: ['expenses'] });
    void qc.invalidateQueries({ queryKey: ['analytics'] });
  };

  const create = useMutation({
    mutationFn: (payload: { name: string; icon?: string; colorToken?: string }) =>
      apiFetch<{ item: ExpenseCategoryDto }>('/api/categories', {
        method: 'POST',
        body: JSON.stringify(payload),
      }).then((r) => r.item),
    onSuccess: invalidate,
  });

  const update = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: { name?: string; icon?: string; colorToken?: string; isArchived?: boolean };
    }) =>
      apiFetch<{ item: ExpenseCategoryDto }>(`/api/categories/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }).then((r) => r.item),
    onSuccess: invalidate,
  });

  return { create, update };
}

export function useBudgetMutations() {
  const invalidate = useInvalidateFinanceQueries();

  const upsert = useMutation({
    mutationFn: (payload: { month: string; categoryId: string | null; limitMinor: number; currency?: string }) =>
      apiFetch<{ item: BudgetDto }>('/api/budgets', {
        method: 'PUT',
        body: JSON.stringify(payload),
      }).then((r) => r.item),
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ id: string }>(`/api/budgets/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });

  return { upsert, remove };
}

export function useRecurringMutations() {
  const invalidate = useInvalidateFinanceQueries();

  const create = useMutation({
    mutationFn: (payload: {
      title: string;
      suggestedAmountMinor: number;
      categoryId: string;
      paymentMethod: PaymentMethod;
      interval: RecurrenceInterval;
      nextDueDate: string;
      merchant?: string | null;
      notes?: string | null;
    }) =>
      apiFetch<{ item: RecurringExpenseTemplateDto }>('/api/recurring', {
        method: 'POST',
        body: JSON.stringify(payload),
      }).then((r) => r.item),
    onSuccess: invalidate,
  });

  const update = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Record<string, unknown> }) =>
      apiFetch<{ item: RecurringExpenseTemplateDto }>(`/api/recurring/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }).then((r) => r.item),
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ id: string }>(`/api/recurring/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });

  return { create, update, remove };
}

export function useUpdateSettingsMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: Partial<UserSettingsDto>) =>
      apiFetch<{ settings: UserSettingsDto }>('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }).then((r) => r.settings),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['analytics'] });
      void qc.invalidateQueries({ queryKey: ['budgets'] });
    },
  });
}

export function useImportPreviewMutation() {
  return useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return apiFetch<ImportPreviewResponse>('/api/imports/preview', {
        method: 'POST',
        body: form,
      });
    },
  });
}

export function useImportCommitMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: {
      file: File;
      mode: 'merge' | 'replace';
      conflictPolicy: 'skip' | 'overwrite';
      password?: string;
    }) => {
      const form = new FormData();
      form.append('file', args.file);
      form.append('mode', args.mode);
      form.append('conflictPolicy', args.conflictPolicy);
      if (args.password) form.append('password', args.password);
      return apiFetch<ImportCommitResponse>('/api/imports/commit', {
        method: 'POST',
        body: form,
      });
    },
    onSuccess: () => {
      void qc.invalidateQueries();
    },
  });
}
