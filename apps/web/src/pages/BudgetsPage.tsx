import {
  getCurrentMonthInTimeZone,
  minorToMajorString,
  parseMajorToMinor,
  type BudgetDto,
} from '@tracker/shared';
import { AlertTriangle, CheckCircle2, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { MoneyText } from '../components/ui/MoneyText';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/States';
import { useToast } from '../components/ui/ToastContext';
import {
  useBudgetMutations,
  useBudgetsQuery,
  useCategoriesQuery,
} from '../features/api/hooks';
import { useAuth } from '../features/auth/AuthContext';

function StatusBadge({ status, percent }: { status: BudgetDto['status']; percent: number }) {
  if (status === 'exceeded') {
    return (
      <span className="badge badge-danger">
        <AlertTriangle size={12} /> Over budget ({percent}%)
      </span>
    );
  }
  if (status === 'critical') {
    return (
      <span className="badge badge-danger">
        <AlertTriangle size={12} /> Critical ({percent}%)
      </span>
    );
  }
  if (status === 'warning') {
    return (
      <span className="badge badge-warning">
        <AlertTriangle size={12} /> Near limit ({percent}%)
      </span>
    );
  }
  return (
    <span className="badge badge-success">
      <CheckCircle2 size={12} /> On track ({percent}%)
    </span>
  );
}

export function BudgetsPage() {
  const { settings } = useAuth();
  const { showToast } = useToast();
  const currency = settings?.currency ?? 'INR';
  const [month, setMonth] = useState(
    getCurrentMonthInTimeZone(settings?.timezone ?? 'Asia/Kolkata')
  );
  const [categoryId, setCategoryId] = useState<string>(''); // '' = Overall
  const [limitText, setLimitText] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingBudget, setDeletingBudget] = useState<BudgetDto | null>(null);

  const budgetsQuery = useBudgetsQuery(month);
  const categoriesQuery = useCategoriesQuery(false);
  const { upsert, remove } = useBudgetMutations();

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    let limitMinor: number;
    try {
      limitMinor = parseMajorToMinor(limitText, currency);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Invalid budget limit.');
      return;
    }

    try {
      await upsert.mutateAsync({
        month,
        categoryId: categoryId || null,
        limitMinor,
        currency,
      });
      setLimitText('');
      showToast({ message: 'Budget saved to PostgreSQL.', variant: 'success' });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save budget.');
    }
  };

  const handleEditPrefill = (b: BudgetDto) => {
    setCategoryId(b.categoryId ?? '');
    setLimitText(minorToMajorString(b.limitMinor, b.currency));
  };

  const items = budgetsQuery.data?.items ?? [];

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div className="stack-xs">
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Budgets</h1>
          <p className="text-sm text-secondary" style={{ margin: 0 }}>
            Set monthly overall and category spending limits. Alerts are shown inside the app only.
          </p>
        </div>
        <div className="field-group">
          <label className="field-label" htmlFor="budget-month">
            Month
          </label>
          <input
            id="budget-month"
            type="month"
            className="input"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </div>
      </div>

      <form onSubmit={handleSave} className="card stack-md" noValidate>
        <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Set or Update Budget for {month}</h2>
        {formError && (
          <div role="alert" className="badge badge-danger" style={{ borderRadius: 8, padding: 10 }}>
            {formError}
          </div>
        )}
        <div className="grid-2">
          <div className="field-group">
            <label className="field-label" htmlFor="budget-scope">
              Scope
            </label>
            <select
              id="budget-scope"
              className="select"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Overall Monthly Budget</option>
              {(categoriesQuery.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="budget-limit">
              Monthly Limit ({currency})
            </label>
            <input
              id="budget-limit"
              type="text"
              inputMode="decimal"
              placeholder="e.g. 25000.00"
              className="input font-mono"
              value={limitText}
              onChange={(e) => setLimitText(e.target.value)}
            />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary" disabled={upsert.isPending}>
            {upsert.isPending ? 'Saving...' : 'Save Budget'}
          </button>
        </div>
      </form>

      {budgetsQuery.isLoading && <LoadingSkeleton rows={4} />}
      {budgetsQuery.isError && (
        <ErrorState
          message={budgetsQuery.error.message}
          onRetry={() => void budgetsQuery.refetch()}
        />
      )}

      {!budgetsQuery.isLoading && items.length === 0 && (
        <EmptyState
          title={`No budgets configured for ${month}`}
          description="Add an overall monthly limit or category budgets above to track your spending pace."
        />
      )}

      {items.length > 0 && (
        <div className="stack-md">
          {items.map((b) => {
            const pctWidth = Math.min(100, Math.max(0, b.percentUsed));
            const barColor =
              b.status === 'exceeded' || b.status === 'critical'
                ? 'var(--status-danger)'
                : b.status === 'warning'
                  ? 'var(--status-warning)'
                  : 'var(--status-success)';

            return (
              <div key={b.id} className="card stack-sm">
                <div className="row-between">
                  <div className="row">
                    <strong>{b.categoryName ?? 'Overall Monthly Budget'}</strong>
                    <StatusBadge status={b.status} percent={b.percentUsed} />
                  </div>
                  <div className="row">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '5px 10px', fontSize: '0.8rem' }}
                      onClick={() => handleEditPrefill(b)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      style={{ padding: 6, color: 'var(--status-danger)' }}
                      aria-label={`Delete budget ${b.categoryName ?? 'Overall'}`}
                      onClick={() => setDeletingBudget(b)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>

                <div
                  style={{
                    height: 10,
                    background: 'var(--bg-surface-muted)',
                    borderRadius: 99,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${pctWidth}%`,
                      height: '100%',
                      background: barColor,
                    }}
                  />
                </div>

                <div className="row-between text-sm">
                  <span>
                    Spent: <strong><MoneyText amountMinor={b.spentMinor} currency={b.currency} /></strong>{' '}
                    of <MoneyText amountMinor={b.limitMinor} currency={b.currency} />
                  </span>
                  <span>
                    {b.remainingMinor >= 0 ? 'Remaining: ' : 'Over by: '}
                    <strong>
                      <MoneyText amountMinor={Math.abs(b.remainingMinor)} currency={b.currency} />
                    </strong>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingBudget)}
        title="Delete budget?"
        description="Remove this budget limit? Your recorded expenses will not be affected."
        confirmLabel="Delete"
        danger
        busy={remove.isPending}
        onConfirm={async () => {
          if (!deletingBudget) return;
          await remove.mutateAsync(deletingBudget.id);
          setDeletingBudget(null);
          showToast({ message: 'Budget removed.', variant: 'info' });
        }}
        onCancel={() => setDeletingBudget(null)}
      />
    </div>
  );
}
