import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExpenseCategoryDto } from '@tracker/shared';
import { MoneyText } from '../components/ui/MoneyText';
import { ExpenseForm } from '../components/expenses/ExpenseForm';
import { ApiClientError } from '../lib/api-client';
import {
  connectAndSaveLocalWorkbook,
  getLocalWorkbookState,
} from '../excel/local-file-handle.service';

const mockDraftStore = vi.hoisted(() => ({
  draft: undefined as Record<string, unknown> | undefined,
  meta: undefined as Record<string, unknown> | undefined,
}));

vi.mock('../lib/drafts-db', () => ({
  localDb: {
    localExcelMeta: {
      get: vi.fn(async () => mockDraftStore.meta),
      put: vi.fn(async (val: Record<string, unknown>) => {
        mockDraftStore.meta = val;
      }),
    },
  },
  getUnsavedDraft: vi.fn(async () => mockDraftStore.draft),
  saveUnsavedDraft: vi.fn(async (val: Record<string, unknown>) => {
    mockDraftStore.draft = { ...val, id: 'active-expense-draft', savedAt: new Date().toISOString() };
  }),
  clearUnsavedDraft: vi.fn(async () => {
    mockDraftStore.draft = undefined;
  }),
}));

vi.mock('../features/auth/AuthContext', () => ({
  useAuth: () => ({
    settings: {
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      weekStart: 'monday',
      dateFormat: 'DD/MM/YYYY',
      theme: 'light',
      defaultDashboardRange: 'this_month',
      defaultCategoryId: null,
      defaultPaymentMethod: 'UPI',
      budgetWarningPct: 75,
      budgetCriticalPct: 90,
    },
  }),
}));

const CATEGORIES: ExpenseCategoryDto[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Food & Dining',
    icon: 'utensils',
    colorToken: '#f97316',
    isDefault: true,
    isArchived: false,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
  },
];

describe('Tracker UI components & local Excel fallback', () => {
  beforeEach(() => {
    mockDraftStore.draft = undefined;
    mockDraftStore.meta = undefined;
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker;
    delete (window as { showOpenFilePicker?: unknown }).showOpenFilePicker;
  });

  it('formats minor currency cleanly with MoneyText', () => {
    render(<MoneyText amountMinor={125075} currency="INR" />);
    expect(screen.getByText('₹1,250.75')).toBeInTheDocument();
  });

  it('calculates quantity × unit price prompt, guards double submit, and saves local draft on API failure', async () => {
    let rejectFn!: (err: unknown) => void;
    const onSubmitExpense = vi.fn(
      () =>
        new Promise<void>((_, reject) => {
          rejectFn = reject;
        })
    );

    render(
      <ExpenseForm
        categories={CATEGORIES}
        mode="create"
        onSubmitExpense={onSubmitExpense}
      />
    );

    fireEvent.change(screen.getByLabelText(/Item \/ Product/i), {
      target: { value: 'Specialty Coffee Beans' },
    });
    fireEvent.change(screen.getByLabelText(/Total Amount/i), {
      target: { value: '400.00' },
    });
    fireEvent.change(screen.getByLabelText(/Quantity/i), {
      target: { value: '2' },
    });
    fireEvent.change(screen.getByLabelText(/Unit Price/i), {
      target: { value: '250.00' },
    });

    expect(screen.getByText(/Update total amount\?/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Use calculated total/i }));
    expect((screen.getByLabelText(/Total Amount/i) as HTMLInputElement).value).toBe('500.00');

    const saveBtn = screen.getByRole('button', { name: /Save & return/i });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn); // Double-submit blocked
    expect(onSubmitExpense).toHaveBeenCalledTimes(1);

    // Reject with network error -> preserves local draft clearly labeled
    rejectFn(new ApiClientError(0, 'NETWORK_ERROR', 'API unreachable', undefined, true));

    await waitFor(() => {
      expect(screen.getByText(/Draft — not saved to PostgreSQL/i)).toBeInTheDocument();
      expect(screen.getByRole('alert')).toHaveTextContent('API unreachable');
    });
  });

  it('falls back cleanly to Download-only mode and handles NotAllowedError without crashing', async () => {
    const unsupported = await getLocalWorkbookState();
    expect(unsupported.supported).toBe(false);
    expect(unsupported.status).toBe('download-only');

    (window as { showSaveFilePicker?: unknown }).showSaveFilePicker = vi.fn(async () => {
      throw new DOMException('Denied', 'NotAllowedError');
    });
    (window as { showOpenFilePicker?: unknown }).showOpenFilePicker = vi.fn();

    const denied = await connectAndSaveLocalWorkbook('pick-new');
    expect(denied.outcome).toBe('permission-denied');
    expect(denied.message).toMatch(/Reconnect your Excel file/i);
  });
});
