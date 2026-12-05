import type { ExpenseDto } from '@tracker/shared';
import { useLocation, useNavigate } from 'react-router-dom';
import { ExpenseForm, type ExpenseFormPayload } from '../components/expenses/ExpenseForm';
import { ErrorState, LoadingSkeleton } from '../components/ui/States';
import { useToast } from '../components/ui/ToastContext';
import {
  useCategoriesQuery,
  useCreateExpenseMutation,
  useExpensesQuery,
} from '../features/api/hooks';

export function AddExpensePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { showToast } = useToast();

  const prefill = (location.state as {
    prefill?: Partial<ExpenseDto> & { advanceRecurringId?: string };
  } | null)?.prefill;

  const categoriesQuery = useCategoriesQuery(true);
  const recentQuery = useExpensesQuery({ page: 1, pageSize: 1, sortBy: 'expenseDate', sortDir: 'desc' });
  const createMutation = useCreateExpenseMutation();

  const handleSubmit = async (payload: ExpenseFormPayload, afterAction: 'return' | 'another') => {
    await createMutation.mutateAsync(payload);
    showToast({ message: 'Expense saved to PostgreSQL.', variant: 'success' });
    if (afterAction === 'return') {
      navigate('/');
    }
  };

  if (categoriesQuery.isLoading) {
    return <LoadingSkeleton rows={5} />;
  }

  if (categoriesQuery.isError) {
    return (
      <ErrorState
        message={categoriesQuery.error.message}
        onRetry={() => void categoriesQuery.refetch()}
      />
    );
  }

  return (
    <div className="stack-md" style={{ maxWidth: 760, margin: '0 auto' }}>
      <div className="stack-xs">
        <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
          {prefill?.advanceRecurringId
            ? 'Record Recurring Expense'
            : prefill?.itemName
              ? 'Duplicate Expense'
              : 'Add Expense'}
        </h1>
        <p className="text-sm text-secondary" style={{ margin: 0 }}>
          Expenses are confirmed only after PostgreSQL commits the transaction.
        </p>
      </div>

      <div className="card">
        <ExpenseForm
          categories={categoriesQuery.data ?? []}
          initialExpense={prefill}
          lastExpense={recentQuery.data?.items[0] ?? null}
          mode="create"
          onSubmitExpense={handleSubmit}
          onCancel={() => navigate(-1)}
        />
      </div>
    </div>
  );
}
