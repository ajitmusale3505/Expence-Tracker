import {
  WORKBOOK_FILENAME,
  formatDisplayDate,
  type ImportCommitResponse,
  type ImportPreviewResponse,
} from '@tracker/shared';
import {
  Download,
  FileJson,
  FileSpreadsheet,
  HardDrive,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { useEffect, useState, type ChangeEvent } from 'react';
import { MoneyText } from '../components/ui/MoneyText';
import { useToast } from '../components/ui/ToastContext';
import {
  connectAndSaveLocalWorkbook,
  downloadWorkbookToBrowser,
  getLocalWorkbookState,
  refreshConnectedLocalWorkbook,
  type LocalWorkbookState,
} from '../excel/local-file-handle.service';
import {
  useAnalyticsSummaryQuery,
  useHealthQuery,
  useImportCommitMutation,
  useImportPreviewMutation,
} from '../features/api/hooks';
import { useAuth } from '../features/auth/AuthContext';

export function ReportsPage() {
  const { settings } = useAuth();
  const { showToast } = useToast();
  const dateFormat = settings?.dateFormat ?? 'DD/MM/YYYY';

  const healthQuery = useHealthQuery();
  const summaryQuery = useAnalyticsSummaryQuery('this_month');
  const previewMutation = useImportPreviewMutation();
  const commitMutation = useImportCommitMutation();

  const [wbState, setWbState] = useState<LocalWorkbookState | null>(null);
  const [excelError, setExcelError] = useState<string | null>(null);
  const [busyExcel, setBusyExcel] = useState(false);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [conflictPolicy, setConflictPolicy] = useState<'skip' | 'overwrite'>('skip');
  const [replacePassword, setReplacePassword] = useState('');
  const [commitResult, setCommitResult] = useState<ImportCommitResponse | null>(null);

  const reloadWbState = async () => {
    setWbState(await getLocalWorkbookState());
  };

  useEffect(() => {
    void reloadWbState();
  }, []);

  const handleDownloadExcel = async () => {
    setExcelError(null);
    setBusyExcel(true);
    try {
      await downloadWorkbookToBrowser();
      await reloadWbState();
      showToast({ message: `Downloaded ${WORKBOOK_FILENAME}.`, variant: 'success' });
    } catch (err) {
      setExcelError(
        err instanceof Error
          ? err.message
          : 'Your expenses are safe in PostgreSQL. Excel export failed; try again.'
      );
    } finally {
      setBusyExcel(false);
    }
  };

  const handleConnectLocal = async (mode: 'pick-new' | 'pick-existing') => {
    setExcelError(null);
    setBusyExcel(true);
    try {
      const res = await connectAndSaveLocalWorkbook(mode);
      await reloadWbState();
      if (res.outcome === 'saved') {
        showToast({ message: 'Local master Excel workbook updated.', variant: 'success' });
      } else if (res.outcome !== 'cancelled') {
        setExcelError(res.message ?? 'Local Excel file needs attention.');
      }
    } finally {
      setBusyExcel(false);
    }
  };

  const handleRefreshConnected = async () => {
    setExcelError(null);
    setBusyExcel(true);
    try {
      const res = await refreshConnectedLocalWorkbook();
      await reloadWbState();
      if (res.outcome === 'saved') {
        showToast({ message: 'Connected local workbook refreshed.', variant: 'success' });
      } else if (res.outcome !== 'no-handle') {
        setExcelError(res.message ?? 'Reconnect your Excel file or download a fresh copy.');
      }
    } finally {
      setBusyExcel(false);
    }
  };

  const handleDownloadJson = async () => {
    try {
      const resp = await fetch('/api/exports/backup.json', { credentials: 'include' });
      if (!resp.ok) throw new Error('Failed to generate JSON backup.');
      const blob = await resp.blob();
      const disp = resp.headers.get('content-disposition') ?? '';
      const match = /filename="([^"]+)"/.exec(disp);
      const filename = match?.[1] ?? 'ExpenseTracker-backup.json';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast({ message: `Downloaded ${filename}.`, variant: 'success' });
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Backup download failed.',
        variant: 'error',
      });
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    setPreview(null);
    setCommitResult(null);
    if (!file) return;
    try {
      const res = await previewMutation.mutateAsync(file);
      setPreview(res);
      if (res.format === 'xlsx') {
        setImportMode('merge');
      }
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Failed to preview import file.',
        variant: 'error',
      });
    }
  };

  const handleCommitImport = async () => {
    if (!selectedFile) return;
    try {
      const res = await commitMutation.mutateAsync({
        file: selectedFile,
        mode: importMode,
        conflictPolicy,
        password: importMode === 'replace' ? replacePassword : undefined,
      });
      setCommitResult(res);
      setPreview(null);
      setReplacePassword('');
      showToast({ message: 'Import committed to PostgreSQL.', variant: 'success' });
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Import failed; no changes were applied.',
        variant: 'error',
      });
    }
  };

  const dbConnected = healthQuery.data?.database === 'connected';

  return (
    <div className="stack-lg">
      <div className="stack-xs">
        <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Reports, Excel &amp; Backups</h1>
        <p className="text-sm text-secondary" style={{ margin: 0 }}>
          PostgreSQL 17 is the live source of truth. Manual edits made directly inside a downloaded{' '}
          <code>{WORKBOOK_FILENAME}</code> are not reflected in PostgreSQL unless deliberately
          imported below.
        </p>
      </div>

      {/* Health & Status */}
      <div className="grid-2">
        <div className="card stack-sm">
          <div className="row-between">
            <strong>PostgreSQL Database Health</strong>
            <span className={`badge ${dbConnected ? 'badge-success' : 'badge-danger'}`}>
              {dbConnected ? 'Connected' : 'Unavailable'}
            </span>
          </div>
          <p className="text-sm text-secondary" style={{ margin: 0 }}>
            All exports are generated from a consistent database snapshot of your non-deleted
            transactions.
          </p>
          {summaryQuery.data && (
            <span className="text-xs text-muted">
              Current month total:{' '}
              <MoneyText
                amountMinor={summaryQuery.data.kpis.monthTotalMinor}
                currency={summaryQuery.data.currency}
              />
            </span>
          )}
        </div>

        <div className="card stack-sm">
          <div className="row-between">
            <strong>Canonical Workbook ({WORKBOOK_FILENAME})</strong>
            <span className="badge badge-info">
              {wbState?.supported ? wbState.status : 'Download-only mode'}
            </span>
          </div>
          <p className="text-sm text-secondary" style={{ margin: 0 }}>
            {wbState?.lastExportedAt
              ? `Last ${wbState.lastActionType === 'local-write' ? 'local workbook save' : 'browser download'}: ${new Date(wbState.lastExportedAt).toLocaleString()}`
              : 'No workbook exported from this browser yet.'}
          </p>
          {wbState?.fileName && (
            <span className="text-xs text-muted">Browser target: {wbState.fileName}</span>
          )}
        </div>
      </div>

      {excelError && (
        <div role="alert" className="card" style={{ borderColor: 'var(--status-danger)' }}>
          <p className="text-sm" style={{ margin: 0, color: 'var(--status-danger)' }}>
            {excelError}
          </p>
        </div>
      )}

      {/* Export Controls */}
      <div className="card stack-md">
        <div className="row">
          <FileSpreadsheet size={20} />
          <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Excel Workbook Export</h2>
        </div>

        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-primary"
            disabled={busyExcel}
            onClick={() => void handleDownloadExcel()}
          >
            <Download size={16} />
            <span>Download latest Excel</span>
          </button>

          {wbState?.supported && (
            <>
              {wbState.status === 'connected' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busyExcel}
                  onClick={() => void handleRefreshConnected()}
                >
                  <RefreshCw size={16} />
                  <span>Update connected local workbook</span>
                </button>
              )}
              {wbState.status === 'permission-needed' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busyExcel}
                  onClick={() => void handleRefreshConnected()}
                >
                  <HardDrive size={16} />
                  <span>Reconnect local Excel file</span>
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busyExcel}
                onClick={() => void handleConnectLocal('pick-new')}
              >
                <HardDrive size={16} />
                <span>Save/connect new local workbook</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={busyExcel}
                onClick={() => void handleConnectLocal('pick-existing')}
              >
                <span>Choose existing .xlsx file</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* JSON Backup & Validated Restore */}
      <div className="card stack-md">
        <div className="row-between">
          <div className="row">
            <FileJson size={20} />
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>JSON Backup &amp; Validated Restore</h2>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => void handleDownloadJson()}>
            <Download size={16} />
            <span>Download JSON backup</span>
          </button>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="import-file-input">
            Import JSON backup or {WORKBOOK_FILENAME} (dry-run preview first)
          </label>
          <input
            id="import-file-input"
            type="file"
            accept=".json,.xlsx"
            className="input"
            onChange={(e) => void handleFileChange(e)}
          />
        </div>

        {previewMutation.isPending && <p className="text-sm text-secondary">Validating file...</p>}

        {preview && (
          <div className="card stack-md" style={{ background: 'var(--bg-surface-muted)' }}>
            <div className="row-between">
              <strong>
                Import Preview ({preview.format.toUpperCase()} v{preview.formatVersion})
              </strong>
              <span className="text-xs text-muted">
                {preview.dateRange.from && preview.dateRange.to
                  ? `${formatDisplayDate(preview.dateRange.from, dateFormat)} – ${formatDisplayDate(preview.dateRange.to, dateFormat)}`
                  : 'No dated expenses'}
              </span>
            </div>

            <div className="row-wrap">
              <span className="badge badge-info">Total: {preview.counts.totalExpenses}</span>
              <span className="badge badge-success">New: {preview.counts.newCount}</span>
              <span className="badge badge-neutral">Duplicates: {preview.counts.duplicateCount}</span>
              <span className="badge badge-warning">Conflicts: {preview.counts.conflictingCount}</span>
              <span className="badge badge-danger">Invalid: {preview.counts.invalidCount}</span>
            </div>

            {preview.errors.length > 0 && (
              <div className="stack-xs">
                <strong className="text-sm" style={{ color: 'var(--status-danger)' }}>
                  Validation Issues:
                </strong>
                {preview.errors.slice(0, 10).map((err, i) => (
                  <span key={i} className="text-xs" style={{ color: 'var(--status-danger)' }}>
                    Row {err.rowNumber}: {err.message}
                  </span>
                ))}
              </div>
            )}

            <div className="grid-2">
              <div className="field-group">
                <label className="field-label" htmlFor="import-mode">
                  Import Mode
                </label>
                <select
                  id="import-mode"
                  className="select"
                  value={importMode}
                  onChange={(e) => setImportMode(e.target.value as 'merge' | 'replace')}
                >
                  <option value="merge">Merge by Expense ID (safe)</option>
                  {preview.format === 'json' && (
                    <option value="replace">Replace all current data (destructive)</option>
                  )}
                </select>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="conflict-policy">
                  Conflict Handling
                </label>
                <select
                  id="conflict-policy"
                  className="select"
                  value={conflictPolicy}
                  onChange={(e) => setConflictPolicy(e.target.value as 'skip' | 'overwrite')}
                >
                  <option value="skip">Skip existing/conflicting IDs</option>
                  <option value="overwrite">Overwrite existing matching IDs</option>
                </select>
              </div>
            </div>

            {importMode === 'replace' && (
              <div className="field-group">
                <label className="field-label" htmlFor="replace-password">
                  Re-enter password to confirm Replace (download a JSON backup first)
                </label>
                <input
                  id="replace-password"
                  type="password"
                  className="input"
                  value={replacePassword}
                  onChange={(e) => setReplacePassword(e.target.value)}
                />
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                className={`btn ${importMode === 'replace' ? 'btn-danger' : 'btn-primary'}`}
                disabled={
                  commitMutation.isPending ||
                  preview.counts.invalidCount > 0 ||
                  (importMode === 'replace' && !replacePassword)
                }
                onClick={() => void handleCommitImport()}
              >
                <Upload size={16} />
                <span>
                  {commitMutation.isPending ? 'Committing transaction...' : 'Commit Import'}
                </span>
              </button>
            </div>
          </div>
        )}

        {commitResult && (
          <div className="card" style={{ borderColor: 'var(--status-success)' }}>
            <strong>Import complete ({commitResult.mode})</strong>
            <p className="text-sm text-secondary" style={{ margin: '4px 0 0' }}>
              Inserted: {commitResult.inserted}, Updated: {commitResult.updated}, Skipped:{' '}
              {commitResult.skipped}, Categories created: {commitResult.categoriesCreated}.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
