import {
  PAYMENT_METHODS,
  RECURRENCE_INTERVALS,
  formatDisplayDate,
  getTodayInTimeZone,
  parseMajorToMinor,
  type PaymentMethod,
  type RecurrenceInterval,
  type RecurringExpenseTemplateDto,
} from '@tracker/shared';
import { PlusCircle, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { MoneyText } from '../components/ui/MoneyText';
import { EmptyState, ErrorState, LoadingSkeleton } from '../components/ui/States';
import { useToast } from '../components/ui/ToastContext';
import {
  useCategoriesQuery,
  useRecurringMutations,
  useRecurringQuery,
} from '../features/api/hooks';
import { useAuth } from '../features/auth/AuthContext';

export function RecurringPage() {
  const { settings } = useAuth();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const currency = settings?.currency ?? 'INR';
  const timezone = settings?.timezone ?? 'Asia/Kolkata';
  const dateFormat = settings?.dateFormat ?? 'DD/MM/YYYY';
  const today = getTodayInTimeZone(timezone);

  const recurringQuery = useRecurringQuery();
  const categoriesQuery = useCategoriesQuery(false);
  const { create, update, remove } = useRecurringMutations();

  const [title, setTitle] = useState('');
  const [amountText, setAmountText] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [interval, setInterval] = useState<RecurrenceInterval>('monthly');
  const [nextDueDate, setNextDueDate] = useState(today);
  const [merchant, setMerchant] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingTpl, setDeletingTpl] = useState<RecurringExpenseTemplateDto | null>(null);

  const categories = categoriesQuery.data ?? [];
  const effectiveCategoryId = categoryId || categories[0]?.id || '';

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim() || !effectiveCategoryId) {
      setFormError('Template name and category are required.');
      return;
    }
    let suggestedAmountMinor: number;
    try {
      suggestedAmountMinor = parseMajorToMinor(amountText, currency);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Enter a valid amount.');
      return;
    }

    try {
      await create.mutateAsync({
        title: title.trim(),
        suggestedAmountMinor,
        categoryId: effectiveCategoryId,
        paymentMethod,
        interval,
        nextDueDate,
        merchant: merchant.trim() || null,
        notes: notes.trim() || null,
      });
      setTitle('');
      setAmountText('');
      setMerchant('');
      setNotes('');
      showToast({ message: 'Recurring template saved.', variant: 'success' });
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save template.');
    }
  };

  const handleAddAsExpense = (tpl: RecurringExpenseTemplateDto) => {
    navigate('/expenses/new', {
      state: {
        prefill: {
          expenseDate: today,
          itemName: tpl.title,
          amountMinor: tpl.suggestedAmountMinor,
          categoryId: tpl.categoryId,
          paymentMethod: tpl.paymentMethod,
          merchant: tpl.merchant,
          notes: tpl.notes,
          source: 'recurring-template',
          advanceRecurringId: tpl.id,
        },
      },
    });
  };

  const templates = recurringQuery.data ?? [];

  return (
    <div className="stack-lg">
      <div className="stack-xs">
        <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Recurring Expense Templates</h1>
        <p className="text-sm text-secondary" style={{ margin: 0 }}>
          Templates prefill an expense form when you choose &ldquo;Add as expense&rdquo;. No
          expenses are ever created silently.
        </p>
      </div>

      <form onSubmit={handleCreate} className="card stack-md" noValidate>
        <h2 style={{ margin: 0, fontSize: '1.125rem' }}>New Template</h2>
        {formError && (
          <div role="alert" className="badge badge-danger" style={{ borderRadius: 8, padding: 10 }}>
            {formError}
          </div>
        )}
        <div className="grid-2">
          <div className="field-group">
            <label className="field-label" htmlFor="rec-title">
              Name *
            </label>
            <input
              id="rec-title"
              type="text"
              placeholder="e.g. Internet fiber bill, House rent"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="rec-amount">
              Typical Amount ({currency}) *
            </label>
            <input
              id="rec-amount"
              type="text"
              inputMode="decimal"
              placeholder="0.00"
              className="input font-mono"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
            />
          </div>
        </div>

        <div className="grid-4">
          <div className="field-group">
            <label className="field-label" htmlFor="rec-cat">
              Category
            </label>
            <select
              id="rec-cat"
              className="select"
              value={effectiveCategoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="rec-pm">
              Payment Method
            </label>
            <select
              id="rec-pm"
              className="select"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
            >
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="rec-interval">
              Interval
            </label>
            <select
              id="rec-interval"
              className="select"
              value={interval}
              onChange={(e) => setInterval(e.target.value as RecurrenceInterval)}
            >
              {RECURRENCE_INTERVALS.map((i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="rec-due">
              Next Due Date
            </label>
            <input
              id="rec-due"
              type="date"
              className="input"
              value={nextDueDate}
              onChange={(e) => setNextDueDate(e.target.value)}
            />
          </div>
        </div>

        <div className="grid-2">
          <div className="field-group">
            <label className="field-label" htmlFor="rec-merchant">
              Merchant (optional)
            </label>
            <input
              id="rec-merchant"
              type="text"
              className="input"
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="rec-notes">
              Notes (optional)
            </label>
            <input
              id="rec-notes"
              type="text"
              className="input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary" disabled={create.isPending}>
            {create.isPending ? 'Saving...' : 'Create Template'}
          </button>
        </div>
      </form>

      {recurringQuery.isLoading && <LoadingSkeleton rows={4} />}
      {recurringQuery.isError && (
        <ErrorState
          message={recurringQuery.error.message}
          onRetry={() => void recurringQuery.refetch()}
        />
      )}

      {!recurringQuery.isLoading && templates.length === 0 && (
        <EmptyState
          title="No recurring templates yet"
          description="Create templates for rent, utilities, or subscriptions to speed up manual expense recording."
        />
      )}

      {templates.length > 0 && (
        <div className="stack-sm">
          {templates.map((tpl) => {
            const badgeClass =
              tpl.dueStatus === 'overdue'
                ? 'badge-danger'
                : tpl.dueStatus === 'due_today'
                  ? 'badge-warning'
                  : tpl.dueStatus === 'inactive'
                    ? 'badge-neutral'
                    : 'badge-info';

            const badgeLabel =
              tpl.dueStatus === 'overdue'
                ? 'Past due'
                : tpl.dueStatus === 'due_today'
                  ? 'Due today'
                  : tpl.dueStatus === 'inactive'
                    ? 'Paused'
                    : 'Upcoming';

            return (
              <div key={tpl.id} className="card row-between">
                <div className="stack-xs">
                  <div className="row">
                    <strong>{tpl.title}</strong>
                    <span className={`badge ${badgeClass}`}>{badgeLabel}</span>
                    <span className="badge badge-neutral">{tpl.interval}</span>
                  </div>
                  <span className="text-sm text-secondary">
                    <MoneyText amountMinor={tpl.suggestedAmountMinor} currency={tpl.currency} /> ·{' '}
                    {tpl.categoryName} · {tpl.paymentMethod} · Due{' '}
                    {formatDisplayDate(tpl.nextDueDate, dateFormat)}
                  </span>
                </div>

                <div className="row-wrap">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => handleAddAsExpense(tpl)}
                  >
                    <PlusCircle size={15} />
                    <span>Add as expense</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() =>
                      void update.mutateAsync({
                        id: tpl.id,
                        payload: { isActive: !tpl.isActive },
                      })
                    }
                  >
                    {tpl.isActive ? 'Pause' : 'Resume'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ color: 'var(--status-danger)' }}
                    aria-label={`Delete ${tpl.title}`}
                    onClick={() => setDeletingTpl(tpl)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletingTpl)}
        title="Delete recurring template?"
        description="This removes only the template; existing saved expenses stay untouched."
        confirmLabel="Delete"
        danger
        busy={remove.isPending}
        onConfirm={async () => {
          if (!deletingTpl) return;
          await remove.mutateAsync(deletingTpl.id);
          setDeletingTpl(null);
          showToast({ message: 'Recurring template deleted.', variant: 'info' });
        }}
        onCancel={() => setDeletingTpl(null)}
      />
    </div>
  );
}
