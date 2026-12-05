import { WORKBOOK_FILENAME } from '@tracker/shared';
import { localDb } from '../lib/drafts-db';

export type LocalWorkbookStatus =
  | 'download-only'
  | 'ready-to-connect'
  | 'connected'
  | 'permission-needed'
  | 'write-failed';

export interface LocalWorkbookState {
  supported: boolean;
  status: LocalWorkbookStatus;
  fileName: string | null;
  lastActionType: 'download' | 'local-write' | null;
  lastExportedAt: string | null;
}

let writeInFlight: Promise<void> | null = null;

export function isFileSystemAccessSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.showSaveFilePicker === 'function' &&
    typeof window.showOpenFilePicker === 'function'
  );
}

export async function getLocalWorkbookState(): Promise<LocalWorkbookState> {
  const meta = await localDb.localExcelMeta.get('master');
  const supported = isFileSystemAccessSupported();

  if (!supported) {
    return {
      supported: false,
      status: 'download-only',
      fileName: WORKBOOK_FILENAME,
      lastActionType: meta?.lastActionType ?? null,
      lastExportedAt: meta?.lastExportedAt ?? null,
    };
  }

  if (!meta?.handle) {
    return {
      supported: true,
      status: 'ready-to-connect',
      fileName: null,
      lastActionType: meta?.lastActionType ?? null,
      lastExportedAt: meta?.lastExportedAt ?? null,
    };
  }

  try {
    const perm = await meta.handle.queryPermission?.({ mode: 'readwrite' });
    return {
      supported: true,
      status: perm === 'granted' ? 'connected' : 'permission-needed',
      fileName: meta.handle.name,
      lastActionType: meta.lastActionType,
      lastExportedAt: meta.lastExportedAt,
    };
  } catch {
    return {
      supported: true,
      status: 'permission-needed',
      fileName: meta.fileName,
      lastActionType: meta.lastActionType,
      lastExportedAt: meta.lastExportedAt,
    };
  }
}

export async function fetchWorkbookBytes(): Promise<Blob> {
  const response = await fetch('/api/exports/expenses.xlsx', {
    method: 'GET',
    credentials: 'include',
  });
  if (!response.ok) {
    throw new Error('Your expenses are safe in PostgreSQL. Excel export failed; try again.');
  }
  return response.blob();
}

export async function downloadWorkbookToBrowser(): Promise<void> {
  const blob = await fetchWorkbookBytes();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = WORKBOOK_FILENAME;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);

  const prev = await localDb.localExcelMeta.get('master');
  await localDb.localExcelMeta.put({
    id: 'master',
    fileName: prev?.fileName ?? WORKBOOK_FILENAME,
    handle: prev?.handle,
    lastActionType: 'download',
    lastExportedAt: new Date().toISOString(),
  });
}

async function writeBlobToHandle(handle: FileSystemFileHandle, blob: Blob): Promise<void> {
  if (writeInFlight) {
    await writeInFlight;
  }
  writeInFlight = (async () => {
    const writable = await handle.createWritable();
    try {
      await writable.write(blob);
    } finally {
      await writable.close();
    }
  })();

  try {
    await writeInFlight;
  } finally {
    writeInFlight = null;
  }
}

export async function connectAndSaveLocalWorkbook(mode: 'pick-new' | 'pick-existing'): Promise<{
  outcome: 'saved' | 'cancelled' | 'permission-denied' | 'failed';
  message?: string;
}> {
  if (!isFileSystemAccessSupported()) {
    return { outcome: 'failed', message: 'Browser is in Download-only mode.' };
  }

  try {
    let handle: FileSystemFileHandle;
    if (mode === 'pick-new') {
      handle = await window.showSaveFilePicker!({
        suggestedName: WORKBOOK_FILENAME,
        types: [
          {
            description: 'Excel Workbook',
            accept: {
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
            },
          },
        ],
      });
    } else {
      const [picked] = await window.showOpenFilePicker!({
        multiple: false,
        types: [
          {
            description: 'Excel Workbook',
            accept: {
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
            },
          },
        ],
      });
      if (!picked) return { outcome: 'cancelled' };
      handle = picked;
    }

    const perm = await handle.requestPermission?.({ mode: 'readwrite' });
    if (perm && perm !== 'granted') {
      return {
        outcome: 'permission-denied',
        message: 'Reconnect your Excel file or download a fresh copy.',
      };
    }

    const blob = await fetchWorkbookBytes();
    await writeBlobToHandle(handle, blob);

    await localDb.localExcelMeta.put({
      id: 'master',
      fileName: handle.name,
      handle,
      lastActionType: 'local-write',
      lastExportedAt: new Date().toISOString(),
    });

    return { outcome: 'saved' };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { outcome: 'cancelled' };
    }
    if (err instanceof DOMException && err.name === 'NotAllowedError') {
      return {
        outcome: 'permission-denied',
        message: 'Reconnect your Excel file or download a fresh copy.',
      };
    }
    return {
      outcome: 'failed',
      message:
        err instanceof Error
          ? err.message
          : 'Your expenses are safe in PostgreSQL. Local Excel write failed; use Download latest Excel.',
    };
  }
}

export async function refreshConnectedLocalWorkbook(): Promise<{
  outcome: 'saved' | 'permission-denied' | 'no-handle' | 'failed';
  message?: string;
}> {
  const meta = await localDb.localExcelMeta.get('master');
  if (!meta?.handle) return { outcome: 'no-handle' };

  try {
    const perm = await meta.handle.requestPermission?.({ mode: 'readwrite' });
    if (perm && perm !== 'granted') {
      return {
        outcome: 'permission-denied',
        message: 'Reconnect your Excel file or download a fresh copy.',
      };
    }
    const blob = await fetchWorkbookBytes();
    await writeBlobToHandle(meta.handle, blob);
    await localDb.localExcelMeta.put({
      ...meta,
      lastActionType: 'local-write',
      lastExportedAt: new Date().toISOString(),
    });
    return { outcome: 'saved' };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'NotAllowedError') {
      return {
        outcome: 'permission-denied',
        message: 'Reconnect your Excel file or download a fresh copy.',
      };
    }
    return {
      outcome: 'failed',
      message: 'Your expenses are safe in PostgreSQL. Local Excel file needs attention.',
    };
  }
}
