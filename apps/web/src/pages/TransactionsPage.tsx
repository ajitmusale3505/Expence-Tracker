import {
  PAYMENT_METHODS,
  formatDisplayDate,
  parseMajorToMinor,
  type ExpenseDto,
  type PaymentMethod,
} from '@tracker/shared';
import { Copy, Edit2, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ExpenseForm, type ExpenseFormPayload } from '../components/expenses/ExpenseForm';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { MoneyText } from '../components/ui/MoneyText';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/States';
import { useToast } from '../components/ui/ToastContext';
import {
  useCategoriesQuery,
  useDeleteExpenseMutation,
  useExpensesQuery,
  useRestoreExpenseMutation,
  useUpdateExpenseMutation,
  type ExpensesFilterParams,
} from '../features/api/hooks';
import { useAuth } from '../features/auth/AuthContext';

export function TransactionsPage() {
  const { settings } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const dateFormat = settings?.dateFormat ?? 'DD/MM/YYYY';
  const currency = settings?.currency ?? 'INR';

  const [searchInput, setSearchInput] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [sortBy, setSortBy] = useState<ExpensesFilterParams['sortBy']>('expenseDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const [editingExpense, setEditingExpense] = useState<ExpenseDto | null>(null);
  const [deletingExpense, setDeletingExpense] = useState<ExpenseDto | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(searchInput);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  let minMinor: number | undefined;
  let maxMinor: number | undefined;
  try {
    if (minAmount.trim()) minMinor = parseMajorToMinor(minAmount, currency);
  } catch {
    minMinor = undefined;
  }
  try {
    if (maxAmount.trim()) maxMinor = parseMajorToMinor(maxAmount, currency);
  } catch {
    maxMinor = undefined;
  }

  const filters: ExpensesFilterParams = {
    q: debouncedQ || undefined,
    from: from || undefined,
    to: to || undefined,
    categoryId: categoryId || undefined,
    paymentMethod: paymentMethod || undefined,
    minMinor,
    maxMinor,
    sortBy,
    sortDir,
    page,
    pageSize: 20,
  };

  const categoriesQuery = useCategoriesQuery(true);
  const expensesQuery = useExpensesQuery(filters);
  const updateMutation = useUpdateExpenseMutation();
  const deleteMutation = useDeleteExpenseMutation();
  const restoreMutation = useRestoreExpenseMutation();

  const hasActiveFilters = Boolean(
    debouncedQ || from || to || categoryId || paymentMethod || minAmount || maxAmount
  );

  const resetFilters = () => {
    setSearchInput('');
    setDebouncedQ('');
    setFrom('');
    setTo('');
    setCategoryId('');
    setPaymentMethod('');
    setMinAmount('');
    setMaxAmount('');
    setPage(1);
  };

  const handleDuplicate = (exp: ExpenseDto) => {
    navigate('/expenses/new', {
      state: {
        prefill: {
          itemName: exp.itemName,
          amountMinor: exp.amountMinor,
          categoryId: exp.categoryId,
          paymentMethod: exp.paymentMethod,
          quantity: exp.quantity,
          unitPriceMinor: exp.unitPriceMinor,
          merchant: exp.merchant,
          notes: exp.notes,
          tags: exp.tags,
          source: 'manual',
        },
      },
    });
  };

  const handleDeleteConfirm = async () => {
    if (!deletingExpense) return;
    const target = deletingExpense;
    try {
      await deleteMutation.mutateAsync(target.id);
      setDeletingExpense(null);
      showToast({
        message: `Deleted "${target.itemName}".`,
        variant: 'info',
        actionLabel: 'Undo',
        onAction: async () => {
          await restoreMutation.mutateAsync(target.id);
          showToast({ message: 'Expense restored to PostgreSQL.', variant: 'success' });
        },
      });
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to delete expense.',
        variant: 'error',
      });
    }
  };

  const handleEditSubmit = async (payload: ExpenseFormPayload) => {
    if (!editingExpense) return;
    await updateMutation.mutateAsync({ id: editingExpense.id, payload });
    setEditingExpense(null);
    showToast({ message: 'Expense updated in PostgreSQL.', variant: 'success' });
  };

  useEffect(() => {
    if (!editingExpense) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditingExpense(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingExpense]);

  const data = expensesQuery.data;
  const categories = categoriesQuery.data ?? [];

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div className="stack-xs">
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Transactions</h1>
          <p className="text-sm text-secondary" style={{ margin: 0 }}>
            Search, filter, sort, edit, duplicate, or delete PostgreSQL expense records.
          </p>
        </div>
        <Link to="/expenses/new" className="btn btn-primary">
          <Plus size={16} />
          <span>Add Expense</span>
        </Link>
      </div>

      {/* Filters */}
      <div className="card stack-md">
        <div className="grid-4">
          <div className="field-group">
            <label className="field-label" htmlFor="tx-search">
              Search (item, merchant, note, tag)
            </label>
            <div style={{ position: 'relative' }}>
              <Search
                size={16}
                style={{ position: 'absolute', left: 10, top: 12, color: 'var(--text-muted)' }}
              />
              <input
                id="tx-search"
                type="search"
                className="input"
                style={{ paddingLeft: 34 }}
                placeholder="Search expenses..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="tx-category">
              Category
            </label>
            <select
              id="tx-category"
              className="select"
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.isArchived ? ' (Archived)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="tx-pm">
              Payment Method
            </label>
            <select
              id="tx-pm"
              className="select"
              value={paymentMethod}
              onChange={(e) => {
                setPaymentMethod(e.target.value as PaymentMethod | '');
                setPage(1);
              }}
            >
              <option value="">All methods</option>
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="tx-sort">
              Sort By
            </label>
            <div className="row" style={{ gap: 6 }}>
              <select
                id="tx-sort"
                className="select"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as ExpensesFilterParams['sortBy']);
                  setPage(1);
                }}
              >
                <option value="expenseDate">Date</option>
                <option value="amountMinor">Amount</option>
                <option value="itemName">Item</option>
                <option value="category">Category</option>
                <option value="paymentMethod">Payment method</option>
              </select>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'))}
                aria-label="Toggle sort direction"
              >
                {sortDir === 'desc' ? '↓' : '↑'}
              </button>
            </div>
          </div>
        </div>

        <div className="grid-4">
          <div className="field-group">
            <label className="field-label" htmlFor="tx-from">
              From Date
            </label>
            <input
              id="tx-from"
              type="date"
              className="input"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="tx-to">
              To Date
            </label>
            <input
              id="tx-to"
              type="date"
              className="input"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="tx-min">
              Min Amount
            </label>
            <input
              id="tx-min"
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              className="input font-mono"
              value={minAmount}
              onChange={(e) => {
                setMinAmount(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="tx-max">
              Max Amount
            </label>
            <input
              id="tx-max"
              type="text"
              inputMode="decimal"
              placeholder="Any"
              className="input font-mono"
              value={maxAmount}
              onChange={(e) => {
                setMaxAmount(e.target.value);
                setPage(1);
              }}
            />
          </div>
        </div>

        {hasActiveFilters && (
          <div className="row-wrap">
            {debouncedQ && (
              <span className="badge badge-info">
                Query: {debouncedQ}
                <button
                  type="button"
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedQ('');
                  }}
                  aria-label="Clear search"
                >
                  <X size={12} />
                </button>
              </span>
            )}
            <button type="button" className="btn btn-ghost" onClick={resetFilters}>
              <RotateCcw size={14} /> Reset filters
            </button>
          </div>
        )}
      </div>

      {/* Filtered Total Summary */}
      {data && (
        <div className="card row-between" style={{ padding: '14px 20px' }}>
          <span className="text-sm text-secondary">
            Showing <strong>{data.items.length}</strong> of <strong>{data.filteredCount}</strong>{' '}
            matching transaction{data.filteredCount === 1 ? '' : 's'}
          </span>
          <div className="row">
            <span className="text-sm text-secondary">Filtered Total:</span>
            <strong style={{ fontSize: '1.125rem' }}>
              <MoneyText amountMinor={data.filteredTotalMinor} currency={data.currency} />
            </strong>
          </div>
        </div>
      )}

      {expensesQuery.isLoading && <LoadingSkeleton rows={6} />}
      {expensesQuery.isError && (
        <ErrorState
          message={expensesQuery.error.message}
          onRetry={() => void expensesQuery.refetch()}
        />
      )}

      {data && data.items.length === 0 && (
        <EmptyState
          title={hasActiveFilters ? 'No matching transactions' : 'No expenses recorded yet'}
          description={
            hasActiveFilters
              ? 'Try clearing or widening your search filters.'
              : 'Record your first expense to start building your transaction history.'
          }
          action={
            hasActiveFilters ? (
              <button type="button" className="btn btn-secondary" onClick={resetFilters}>
                Clear all filters
              </button>
            ) : (
              <Link to="/expenses/new" className="btn btn-primary">
                Add Expense
              </Link>
            )
          }
        />
      )}

      {data && data.items.length > 0 && (
        <>
          {/* Desktop table */}
          <div className="card desktop-only-table" style={{ padding: 0, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)', textAlign: 'left' }}>
                  <th style={{ padding: '12px 16px' }}>Date</th>
                  <th style={{ padding: '12px 16px' }}>Item</th>
                  <th style={{ padding: '12px 16px' }}>Category</th>
                  <th style={{ padding: '12px 16px' }}>Method</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Amount</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((exp) => (
                  <tr key={exp.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '12px 16px', whiteSpace: 'nowrap' }}>
                      {formatDisplayDate(exp.expenseDate, dateFormat)}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div className="stack-xs">
                        <strong>{exp.itemName}</strong>
                        {(exp.merchant || exp.tags.length > 0) && (
                          <div className="row-wrap text-xs text-muted">
                            {exp.merchant && <span>{exp.merchant}</span>}
                            {exp.tags.map((t) => (
                              <span key={t} className="badge badge-neutral">
                                #{t}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <span className="badge badge-neutral">{exp.categoryName ?? 'Other'}</span>
                    </td>
                    <td style={{ padding: '12px 16px' }}>{exp.paymentMethod}</td>
                    <td style={{ padding: '12px 16px', textAlign: 'right', fontWeight: 600 }}>
                      <MoneyText amountMinor={exp.amountMinor} currency={exp.currency} />
                    </td>
                    <td style={{ padding: '12px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ padding: 6 }}
                        onClick={() => setEditingExpense(exp)}
                        aria-label={`Edit ${exp.itemName}`}
                        title="Edit"
                      >
                        <Edit2 size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ padding: 6 }}
                        onClick={() => handleDuplicate(exp)}
                        aria-label={`Duplicate ${exp.itemName}`}
                        title="Duplicate for today"
                      >
                        <Copy size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ padding: 6, color: 'var(--status-danger)' }}
                        onClick={() => setDeletingExpense(exp)}
                        aria-label={`Delete ${exp.itemName}`}
                        title="Delete"
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="mobile-only-cards stack-sm">
            {data.items.map((exp) => (
              <div key={exp.id} className="card stack-sm">
                <div className="row-between">
                  <strong>{exp.itemName}</strong>
                  <strong style={{ fontSize: '1rem' }}>
                    <MoneyText amountMinor={exp.amountMinor} currency={exp.currency} />
                  </strong>
                </div>
                <div className="row-between text-xs text-secondary">
                  <span>{formatDisplayDate(exp.expenseDate, dateFormat)}</span>
                  <span>
                    {exp.categoryName} · {exp.paymentMethod}
                  </span>
                </div>
                {exp.merchant && <span className="text-xs text-muted">{exp.merchant}</span>}
                <div className="row" style={{ justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '6px 10px', fontSize: '0.75rem' }}
                    onClick={() => setEditingExpense(exp)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '6px 10px', fontSize: '0.75rem' }}
                    onClick={() => handleDuplicate(exp)}
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ padding: '6px 10px', fontSize: '0.75rem', color: 'var(--status-danger)' }}
                    onClick={() => setDeletingExpense(exp)}
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          {data.pagination.totalPages > 1 && (
            <div className="row-between">
              <span className="text-sm text-secondary">
                Page {data.pagination.page} of {data.pagination.totalPages}
              </span>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={page >= data.pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Edit Modal */}
      {editingExpense && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit expense"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
            zIndex: 80,
            overflowY: 'auto',
          }}
        >
          <div className="card stack-md" style={{ maxWidth: 680, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
            <div className="row-between">
              <h2 style={{ margin: 0, fontSize: '1.25rem' }}>Edit Expense</h2>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setEditingExpense(null)}
                aria-label="Close edit dialog"
              >
                <X size={18} />
              </button>
            </div>
            <ExpenseForm
              categories={categories}
              initialExpense={editingExpense}
              mode="edit"
              onSubmitExpense={handleEditSubmit}
              onCancel={() => setEditingExpense(null)}
            />
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingExpense)}
        title="Delete expense?"
        description={
          deletingExpense
            ? `Delete "${deletingExpense.itemName}"? It will be excluded from totals and exports (you can Undo right after).`
            : ''
        }
        confirmLabel="Delete"
        danger
        busy={deleteMutation.isPending}
        onConfirm={() => void handleDeleteConfirm()}
        onCancel={() => setDeletingExpense(null)}
      />
    </div>
  );
}
