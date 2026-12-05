import {
  PAYMENT_METHODS,
  getCurrencySymbol,
  getTodayInTimeZone,
  minorToMajorString,
  parseMajorToMinor,
  type ExpenseCategoryDto,
  type ExpenseDto,
  type ExpenseSource,
  type PaymentMethod,
} from '@tracker/shared';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useAuth } from '../../features/auth/AuthContext';
import { ApiClientError } from '../../lib/api-client';
import {
  clearUnsavedDraft,
  getUnsavedDraft,
  saveUnsavedDraft,
} from '../../lib/drafts-db';
import { ConfirmDialog } from '../ui/ConfirmDialog';

export interface ExpenseFormPayload {
  expenseDate: string;
  itemName: string;
  amountMinor: number;
  currency: string;
  categoryId: string;
  paymentMethod: PaymentMethod;
  quantity?: number | null;
  unitPriceMinor?: number | null;
  merchant?: string | null;
  notes?: string | null;
  tags: string[];
  source: ExpenseSource;
  advanceRecurringId?: string;
}

interface ExpenseFormProps {
  categories: ExpenseCategoryDto[];
  initialExpense?: Partial<ExpenseDto> & { advanceRecurringId?: string };
  lastExpense?: ExpenseDto | null;
  mode: 'create' | 'edit';
  onSubmitExpense: (payload: ExpenseFormPayload, afterAction: 'return' | 'another') => Promise<void>;
  onCancel?: () => void;
}

const QUICK_PRESETS = [
  { label: 'Coffee', itemName: 'Coffee', paymentMethod: 'UPI' as PaymentMethod },
  { label: 'Groceries', itemName: 'Groceries', paymentMethod: 'UPI' as PaymentMethod },
  { label: 'Cab / Auto', itemName: 'Cab / Auto ride', paymentMethod: 'UPI' as PaymentMethod },
  { label: 'Lunch', itemName: 'Lunch', paymentMethod: 'UPI' as PaymentMethod },
];

export function ExpenseForm({
  categories,
  initialExpense,
  lastExpense,
  mode,
  onSubmitExpense,
  onCancel,
}: ExpenseFormProps) {
  const { settings } = useAuth();
  const currency = settings?.currency ?? 'INR';
  const timezone = settings?.timezone ?? 'Asia/Kolkata';
  const today = useMemo(() => getTodayInTimeZone(timezone), [timezone]);

  const activeCategories = useMemo(
    () => categories.filter((c) => !c.isArchived || c.id === initialExpense?.categoryId),
    [categories, initialExpense?.categoryId]
  );

  const fallbackCategoryId =
    initialExpense?.categoryId ??
    settings?.defaultCategoryId ??
    activeCategories[0]?.id ??
    '';

  const fallbackPayment: PaymentMethod =
    initialExpense?.paymentMethod ?? settings?.defaultPaymentMethod ?? 'UPI';

  const [expenseDate, setExpenseDate] = useState(initialExpense?.expenseDate ?? today);
  const [itemName, setItemName] = useState(initialExpense?.itemName ?? '');
  const [amountText, setAmountText] = useState(
    initialExpense?.amountMinor ? minorToMajorString(initialExpense.amountMinor, currency) : ''
  );
  const [categoryId, setCategoryId] = useState(fallbackCategoryId);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(fallbackPayment);
  const [quantityText, setQuantityText] = useState(
    initialExpense?.quantity !== undefined ? String(initialExpense.quantity) : '1'
  );
  const [unitPriceText, setUnitPriceText] = useState(
    initialExpense?.unitPriceMinor !== undefined
      ? minorToMajorString(initialExpense.unitPriceMinor, currency)
      : ''
  );
  const [merchant, setMerchant] = useState(initialExpense?.merchant ?? '');
  const [notes, setNotes] = useState(initialExpense?.notes ?? '');
  const [tagsText, setTagsText] = useState((initialExpense?.tags ?? []).join(', '));
  const [advanceRecurring, setAdvanceRecurring] = useState(
    Boolean(initialExpense?.advanceRecurringId)
  );

  const [submitting, setSubmitting] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [hasLocalDraft, setHasLocalDraft] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!categoryId && fallbackCategoryId) {
      setCategoryId(fallbackCategoryId);
    }
  }, [categoryId, fallbackCategoryId]);

  useEffect(() => {
    if (mode !== 'create' || initialExpense?.itemName) return;
    void getUnsavedDraft().then((draft) => {
      if (draft) {
        setHasLocalDraft(true);
      }
    });
  }, [mode, initialExpense?.itemName]);

  useEffect(() => {
    if (!isDirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  const calculatedMinor = useMemo(() => {
    if (!unitPriceText.trim() || !quantityText.trim()) return null;
    const qty = Number(quantityText);
    if (!Number.isFinite(qty) || qty <= 0) return null;
    try {
      const unitMinor = parseMajorToMinor(unitPriceText, currency);
      const calc = Math.round(unitMinor * qty);
      return Number.isSafeInteger(calc) && calc > 0 ? calc : null;
    } catch {
      return null;
    }
  }, [unitPriceText, quantityText, currency]);

  const currentAmountMinor = useMemo(() => {
    try {
      return parseMajorToMinor(amountText, currency);
    } catch {
      return null;
    }
  }, [amountText, currency]);

  const isClientValid =
    Boolean(expenseDate) &&
    itemName.trim().length > 0 &&
    currentAmountMinor !== null &&
    Boolean(categoryId);

  const restoreSavedDraft = async () => {
    const draft = await getUnsavedDraft();
    if (!draft) return;
    setExpenseDate(draft.expenseDate);
    setItemName(draft.itemName);
    setAmountText(draft.amountText);
    if (draft.categoryId) setCategoryId(draft.categoryId);
    setPaymentMethod(draft.paymentMethod);
    setQuantityText(draft.quantityText);
    setUnitPriceText(draft.unitPriceText);
    setMerchant(draft.merchant);
    setNotes(draft.notes);
    setTagsText(draft.tagsText);
    setIsDirty(true);
    setHasLocalDraft(false);
  };

  const applyPreset = (preset: (typeof QUICK_PRESETS)[number]) => {
    setItemName(preset.itemName);
    setPaymentMethod(preset.paymentMethod);
    setIsDirty(true);
  };

  const applyDuplicateLast = () => {
    if (!lastExpense) return;
    setExpenseDate(today);
    setItemName(lastExpense.itemName);
    setAmountText(minorToMajorString(lastExpense.amountMinor, currency));
    setCategoryId(lastExpense.categoryId);
    setPaymentMethod(lastExpense.paymentMethod);
    setMerchant(lastExpense.merchant ?? '');
    setNotes(lastExpense.notes ?? '');
    setTagsText(lastExpense.tags.join(', '));
    setIsDirty(true);
  };

  const submitWithAction = async (afterAction: 'return' | 'another') => {
    if (submitting) return;
    setServerError(null);
    const nextErrors: Record<string, string> = {};

    if (!expenseDate) nextErrors.expenseDate = 'Select an expense date.';
    if (!itemName.trim()) nextErrors.itemName = 'Item or description is required.';
    if (!categoryId) nextErrors.categoryId = 'Select a category.';

    let amountMinor: number;
    try {
      amountMinor = parseMajorToMinor(amountText, currency);
    } catch (err) {
      nextErrors.amountMinor = err instanceof Error ? err.message : 'Enter a valid positive amount.';
      amountMinor = 0;
    }

    let quantity: number | null = null;
    if (quantityText.trim()) {
      const q = Number(quantityText);
      if (!Number.isFinite(q) || q <= 0) {
        nextErrors.quantity = 'Quantity must be greater than zero.';
      } else {
        quantity = q;
      }
    }

    let unitPriceMinor: number | null = null;
    if (unitPriceText.trim()) {
      try {
        unitPriceMinor = parseMajorToMinor(unitPriceText, currency);
      } catch (err) {
        nextErrors.unitPriceMinor =
          err instanceof Error ? err.message : 'Unit price must be greater than zero.';
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    const parsedTags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 20);

    const payload: ExpenseFormPayload = {
      expenseDate,
      itemName: itemName.trim(),
      amountMinor,
      currency,
      categoryId,
      paymentMethod,
      quantity,
      unitPriceMinor,
      merchant: merchant.trim() || null,
      notes: notes.trim() || null,
      tags: parsedTags,
      source: initialExpense?.source ?? 'manual',
      ...(advanceRecurring && initialExpense?.advanceRecurringId
        ? { advanceRecurringId: initialExpense.advanceRecurringId }
        : {}),
    };

    try {
      await onSubmitExpense(payload, afterAction);
      await clearUnsavedDraft();
      setHasLocalDraft(false);
      setIsDirty(false);
      if (afterAction === 'another') {
        setItemName('');
        setAmountText('');
        setQuantityText('1');
        setUnitPriceText('');
        setMerchant('');
        setNotes('');
        setTagsText('');
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError(err.message);
        if (err.fields) setFieldErrors(err.fields);
        if (err.isNetworkError && mode === 'create') {
          await saveUnsavedDraft({
            expenseDate,
            itemName,
            amountText,
            categoryId,
            paymentMethod,
            quantityText,
            unitPriceText,
            merchant,
            notes,
            tagsText,
          });
          setHasLocalDraft(true);
        }
      } else {
        setServerError('Unable to save expense. Your form inputs have been preserved.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitWithAction('return');
  };

  const handleCancelClick = () => {
    if (isDirty) {
      setDiscardConfirmOpen(true);
      return;
    }
    onCancel?.();
  };

  return (
    <form onSubmit={handleFormSubmit} className="stack-md" noValidate>
      {mode === 'create' && hasLocalDraft && (
        <div
          className="card row-between"
          style={{ borderColor: 'var(--status-warning)', background: 'var(--status-warning-bg)' }}
        >
          <div className="stack-xs">
            <strong>Draft — not saved to PostgreSQL</strong>
            <span className="text-sm">An unsaved local draft exists in this browser.</span>
          </div>
          <div className="row">
            <button type="button" className="btn btn-secondary" onClick={restoreSavedDraft}>
              Restore draft
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={async () => {
                await clearUnsavedDraft();
                setHasLocalDraft(false);
              }}
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {mode === 'create' && (
        <div className="row-wrap">
          {QUICK_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              className="btn btn-secondary"
              style={{ padding: '6px 12px', fontSize: '0.8125rem' }}
              onClick={() => applyPreset(p)}
            >
              + {p.label}
            </button>
          ))}
          {lastExpense && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '6px 12px', fontSize: '0.8125rem' }}
              onClick={applyDuplicateLast}
            >
              Duplicate last expense
            </button>
          )}
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="badge badge-danger"
          style={{ borderRadius: 8, padding: '10px 14px', whiteSpace: 'normal' }}
        >
          {serverError}
        </div>
      )}

      <div className="grid-2">
        <div className="field-group">
          <label className="field-label" htmlFor="exp-date">
            Expense Date *
          </label>
          <input
            id="exp-date"
            type="date"
            className="input"
            value={expenseDate}
            onChange={(e) => {
              setExpenseDate(e.target.value);
              setIsDirty(true);
            }}
          />
          {fieldErrors.expenseDate && <span className="field-error">{fieldErrors.expenseDate}</span>}
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="exp-amount">
            Total Amount ({getCurrencySymbol(currency)} {currency}) *
          </label>
          <input
            id="exp-amount"
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            className="input font-mono"
            value={amountText}
            onChange={(e) => {
              setAmountText(e.target.value);
              setIsDirty(true);
            }}
          />
          {fieldErrors.amountMinor && <span className="field-error">{fieldErrors.amountMinor}</span>}
        </div>
      </div>

      <div className="field-group">
        <label className="field-label" htmlFor="exp-item">
          Item / Product / Description *
        </label>
        <input
          id="exp-item"
          type="text"
          maxLength={160}
          placeholder="e.g. Fresh vegetables, Metro ticket"
          className="input"
          value={itemName}
          onChange={(e) => {
            setItemName(e.target.value);
            setIsDirty(true);
          }}
        />
        {fieldErrors.itemName && <span className="field-error">{fieldErrors.itemName}</span>}
      </div>

      <div className="grid-2">
        <div className="field-group">
          <label className="field-label" htmlFor="exp-category">
            Category *
          </label>
          <select
            id="exp-category"
            className="select"
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setIsDirty(true);
            }}
          >
            <option value="">Select category</option>
            {activeCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.isArchived ? ' (Archived)' : ''}
              </option>
            ))}
          </select>
          {fieldErrors.categoryId && <span className="field-error">{fieldErrors.categoryId}</span>}
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="exp-payment">
            Payment Method *
          </label>
          <select
            id="exp-payment"
            className="select"
            value={paymentMethod}
            onChange={(e) => {
              setPaymentMethod(e.target.value as PaymentMethod);
              setIsDirty(true);
            }}
          >
            {PAYMENT_METHODS.map((pm) => (
              <option key={pm} value={pm}>
                {pm}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid-2">
        <div className="field-group">
          <label className="field-label" htmlFor="exp-merchant">
            Merchant / Shop (optional)
          </label>
          <input
            id="exp-merchant"
            type="text"
            maxLength={160}
            className="input"
            value={merchant}
            onChange={(e) => {
              setMerchant(e.target.value);
              setIsDirty(true);
            }}
          />
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="exp-tags">
            Tags (comma-separated, optional)
          </label>
          <input
            id="exp-tags"
            type="text"
            placeholder="work, commute, groceries"
            className="input"
            value={tagsText}
            onChange={(e) => {
              setTagsText(e.target.value);
              setIsDirty(true);
            }}
          />
        </div>
      </div>

      <div className="grid-2">
        <div className="field-group">
          <label className="field-label" htmlFor="exp-qty">
            Quantity (optional)
          </label>
          <input
            id="exp-qty"
            type="number"
            step="any"
            min="0.001"
            className="input"
            value={quantityText}
            onChange={(e) => {
              setQuantityText(e.target.value);
              setIsDirty(true);
            }}
          />
          {fieldErrors.quantity && <span className="field-error">{fieldErrors.quantity}</span>}
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="exp-unit-price">
            Unit Price (optional)
          </label>
          <input
            id="exp-unit-price"
            type="text"
            inputMode="decimal"
            placeholder="Optional unit price"
            className="input font-mono"
            value={unitPriceText}
            onChange={(e) => {
              setUnitPriceText(e.target.value);
              setIsDirty(true);
            }}
          />
          {fieldErrors.unitPriceMinor && (
            <span className="field-error">{fieldErrors.unitPriceMinor}</span>
          )}
        </div>
      </div>

      {calculatedMinor !== null && calculatedMinor !== currentAmountMinor && (
        <div className="card row-between" style={{ padding: 12, background: 'var(--status-info-bg)' }}>
          <span className="text-sm">
            Quantity × Unit Price ={' '}
            <strong>
              {getCurrencySymbol(currency)}
              {minorToMajorString(calculatedMinor, currency)}
            </strong>
            . Update total amount?
          </span>
          <button
            type="button"
            className="btn btn-secondary"
            style={{ padding: '4px 12px' }}
            onClick={() => {
              setAmountText(minorToMajorString(calculatedMinor, currency));
              setIsDirty(true);
            }}
          >
            Use calculated total
          </button>
        </div>
      )}

      <div className="field-group">
        <label className="field-label" htmlFor="exp-notes">
          Notes (optional)
        </label>
        <textarea
          id="exp-notes"
          rows={3}
          maxLength={2000}
          className="textarea"
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value);
            setIsDirty(true);
          }}
        />
      </div>

      {initialExpense?.advanceRecurringId && (
        <label className="row text-sm" style={{ cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={advanceRecurring}
            onChange={(e) => setAdvanceRecurring(e.target.checked)}
          />
          <span>Advance this recurring template&apos;s next due date after saving</span>
        </label>
      )}

      <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
        {onCancel && (
          <button type="button" className="btn btn-ghost" onClick={handleCancelClick}>
            Cancel
          </button>
        )}
        {mode === 'create' && (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={!isClientValid || submitting}
            onClick={() => void submitWithAction('another')}
          >
            {submitting ? 'Saving...' : 'Save & add another'}
          </button>
        )}
        <button type="submit" className="btn btn-primary" disabled={!isClientValid || submitting}>
          {submitting
            ? 'Saving to PostgreSQL...'
            : mode === 'edit'
              ? 'Save Changes'
              : 'Save & return'}
        </button>
      </div>

      <ConfirmDialog
        open={discardConfirmOpen}
        title="Discard unsaved changes?"
        description="You have unsaved changes in this expense form. Discard them?"
        confirmLabel="Discard"
        danger
        onConfirm={() => {
          setDiscardConfirmOpen(false);
          setIsDirty(false);
          onCancel?.();
        }}
        onCancel={() => setDiscardConfirmOpen(false)}
      />
    </form>
  );
}
