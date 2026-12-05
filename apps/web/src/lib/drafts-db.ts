import Dexie, { type Table } from 'dexie';
import type { PaymentMethod } from '@tracker/shared';

export interface UnsavedExpenseDraft {
  id: string;
  expenseDate: string;
  itemName: string;
  amountText: string;
  categoryId: string;
  paymentMethod: PaymentMethod;
  quantityText: string;
  unitPriceText: string;
  merchant: string;
  notes: string;
  tagsText: string;
  savedAt: string;
}

export interface LocalExcelMeta {
  id: string; // 'master'
  fileName: string;
  lastActionType: 'download' | 'local-write' | null;
  lastExportedAt: string | null;
  handle?: FileSystemFileHandle;
}

class TrackerLocalDb extends Dexie {
  expenseDrafts!: Table<UnsavedExpenseDraft, string>;
  localExcelMeta!: Table<LocalExcelMeta, string>;

  constructor() {
    super('tracker_local_ui_cache');
    this.version(1).stores({
      expenseDrafts: 'id, savedAt',
      localExcelMeta: 'id',
    });
  }
}

export const localDb = new TrackerLocalDb();

export async function saveUnsavedDraft(draft: Omit<UnsavedExpenseDraft, 'id' | 'savedAt'>) {
  await localDb.expenseDrafts.put({
    ...draft,
    id: 'active-expense-draft',
    savedAt: new Date().toISOString(),
  });
}

export async function getUnsavedDraft(): Promise<UnsavedExpenseDraft | undefined> {
  return localDb.expenseDrafts.get('active-expense-draft');
}

export async function clearUnsavedDraft(): Promise<void> {
  await localDb.expenseDrafts.delete('active-expense-draft');
}
