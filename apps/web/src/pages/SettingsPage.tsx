import {
  APP_VERSION,
  DASHBOARD_RANGES,
  DATE_FORMATS,
  PAYMENT_METHODS,
  THEMES,
  WEEK_STARTS,
  type DashboardRangePreset,
  type DateFormat,
  type PaymentMethod,
  type ThemePreference,
  type WeekStart,
} from '@tracker/shared';
import { Archive, ArchiveRestore, Check, Edit2, LogOut, Plus, ShieldAlert, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../components/ui/ToastContext';
import {
  getLocalWorkbookState,
  type LocalWorkbookState,
} from '../excel/local-file-handle.service';
import {
  useCategoriesQuery,
  useCategoryMutations,
  useInvalidateFinanceQueries,
  useUpdateSettingsMutation,
} from '../features/api/hooks';
import { useAuth } from '../features/auth/AuthContext';
import { ApiClientError, apiFetch } from '../lib/api-client';

export function SettingsPage() {
  const { user, settings, updateLocalSettings, logout, setSessionData } = useAuth();
  const { showToast } = useToast();
  const invalidateAll = useInvalidateFinanceQueries();

  const categoriesQuery = useCategoriesQuery(true);
  const categoryMutations = useCategoryMutations();
  const updateSettings = useUpdateSettingsMutation();

  const [currency, setCurrency] = useState(settings?.currency ?? 'INR');
  const [timezone, setTimezone] = useState(settings?.timezone ?? 'Asia/Kolkata');
  const [weekStart, setWeekStart] = useState<WeekStart>(settings?.weekStart ?? 'monday');
  const [dateFormat, setDateFormat] = useState<DateFormat>(settings?.dateFormat ?? 'DD/MM/YYYY');
  const [theme, setTheme] = useState<ThemePreference>(settings?.theme ?? 'system');
  const [defaultRange, setDefaultRange] = useState<DashboardRangePreset>(
    settings?.defaultDashboardRange ?? 'this_month'
  );
  const [defaultCategoryId, setDefaultCategoryId] = useState(settings?.defaultCategoryId ?? '');
  const [defaultPaymentMethod, setDefaultPaymentMethod] = useState<PaymentMethod | ''>(
    settings?.defaultPaymentMethod ?? ''
  );
  const [warningPct, setWarningPct] = useState(String(settings?.budgetWarningPct ?? 75));
  const [criticalPct, setCriticalPct] = useState(String(settings?.budgetCriticalPct ?? 90));

  const [newCatName, setNewCatName] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [clearPassword, setClearPassword] = useState('');
  const [clearTyped, setClearTyped] = useState('');
  const [wbState, setWbState] = useState<LocalWorkbookState | null>(null);

  useEffect(() => {
    void getLocalWorkbookState().then(setWbState);
  }, []);

  const handleSavePrefs = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const updated = await updateSettings.mutateAsync({
        currency,
        timezone,
        weekStart,
        dateFormat,
        theme,
        defaultDashboardRange: defaultRange,
        defaultCategoryId: defaultCategoryId || null,
        defaultPaymentMethod: defaultPaymentMethod || null,
        budgetWarningPct: Number(warningPct),
        budgetCriticalPct: Number(criticalPct),
      });
      updateLocalSettings(updated);
      showToast({ message: 'Settings saved to PostgreSQL.', variant: 'success' });
    } catch (err) {
      showToast({
        message: err instanceof ApiClientError ? err.message : 'Unable to save settings.',
        variant: 'error',
      });
    }
  };

  const handleAddCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    try {
      await categoryMutations.create.mutateAsync({ name: newCatName.trim() });
      setNewCatName('');
      showToast({ message: 'Category added.', variant: 'success' });
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to create category.',
        variant: 'error',
      });
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ ok: boolean; csrfToken: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (user && settings) {
        setSessionData({ user, settings, csrfToken: res.csrfToken });
      }
      setCurrentPassword('');
      setNewPassword('');
      showToast({ message: 'Password updated and prior sessions revoked.', variant: 'success' });
    } catch (err) {
      showToast({
        message: err instanceof ApiClientError ? err.message : 'Unable to change password.',
        variant: 'error',
      });
    }
  };

  const handleClearAllData = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/settings/clear-data', {
        method: 'POST',
        body: JSON.stringify({ password: clearPassword, confirmation: clearTyped }),
      });
      setClearPassword('');
      setClearTyped('');
      invalidateAll();
      showToast({
        message: 'All application records for your account were cleared.',
        variant: 'info',
      });
    } catch (err) {
      showToast({
        message: err instanceof ApiClientError ? err.message : 'Clear data failed.',
        variant: 'error',
      });
    }
  };

  const handleRenameCategory = async (id: string) => {
    const trimmed = editingCatName.trim();
    if (!trimmed) return;
    try {
      await categoryMutations.update.mutateAsync({ id, payload: { name: trimmed } });
      setEditingCatId(null);
      setEditingCatName('');
      showToast({ message: 'Category renamed.', variant: 'success' });
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Unable to rename category.',
        variant: 'error',
      });
    }
  };

  const categories = categoriesQuery.data ?? [];

  return (
    <div className="stack-lg">
      <div className="row-between">
        <div className="stack-xs">
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Settings</h1>
          <p className="text-sm text-secondary" style={{ margin: 0 }}>
            Configure currency, timezone, theme, categories, security, and backups.
          </p>
        </div>
        <span className="badge badge-neutral">v{APP_VERSION}</span>
      </div>

      {/* Preferences */}
      <form onSubmit={handleSavePrefs} className="card stack-md">
        <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Preferences &amp; Defaults</h2>
        <div className="grid-2">
          <div className="field-group">
            <label className="field-label" htmlFor="set-currency">
              Currency (ISO 4217)
            </label>
            <input
              id="set-currency"
              type="text"
              maxLength={3}
              className="input"
              value={currency}
              onChange={(e) => setCurrency(e.target.value.toUpperCase())}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="set-tz">
              Timezone (IANA)
            </label>
            <input
              id="set-tz"
              type="text"
              className="input"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="set-theme">
              Appearance
            </label>
            <select
              id="set-theme"
              className="select"
              value={theme}
              onChange={(e) => setTheme(e.target.value as ThemePreference)}
            >
              {THEMES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="set-date-fmt">
              Date Format
            </label>
            <select
              id="set-date-fmt"
              className="select"
              value={dateFormat}
              onChange={(e) => setDateFormat(e.target.value as DateFormat)}
            >
              {DATE_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="set-week">
              Start of Week
            </label>
            <select
              id="set-week"
              className="select"
              value={weekStart}
              onChange={(e) => setWeekStart(e.target.value as WeekStart)}
            >
              {WEEK_STARTS.map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="set-dash-range">
              Dashboard Default Period
            </label>
            <select
              id="set-dash-range"
              className="select"
              value={defaultRange}
              onChange={(e) => setDefaultRange(e.target.value as DashboardRangePreset)}
            >
              {DASHBOARD_RANGES.filter((r) => r !== 'custom').map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="set-def-cat">
              Default Expense Category
            </label>
            <select
              id="set-def-cat"
              className="select"
              value={defaultCategoryId}
              onChange={(e) => setDefaultCategoryId(e.target.value)}
            >
              <option value="">First active category</option>
              {categories
                .filter((c) => !c.isArchived)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="set-def-pm">
              Default Payment Method
            </label>
            <select
              id="set-def-pm"
              className="select"
              value={defaultPaymentMethod}
              onChange={(e) => setDefaultPaymentMethod(e.target.value as PaymentMethod | '')}
            >
              <option value="">UPI (default)</option>
              {PAYMENT_METHODS.map((pm) => (
                <option key={pm} value={pm}>
                  {pm}
                </option>
              ))}
            </select>
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="set-warn-pct">
              Budget Warning Threshold (%)
            </label>
            <input
              id="set-warn-pct"
              type="number"
              min={1}
              max={99}
              className="input"
              value={warningPct}
              onChange={(e) => setWarningPct(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="set-crit-pct">
              Budget Critical Threshold (%)
            </label>
            <input
              id="set-crit-pct"
              type="number"
              min={2}
              max={100}
              className="input"
              value={criticalPct}
              onChange={(e) => setCriticalPct(e.target.value)}
            />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary" disabled={updateSettings.isPending}>
            {updateSettings.isPending ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>

      {/* Categories */}
      <div className="card stack-md">
        <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Categories</h2>
        <form onSubmit={handleAddCategory} className="row">
          <input
            type="text"
            className="input"
            placeholder="Add custom category..."
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
          />
          <button type="submit" className="btn btn-secondary">
            <Plus size={16} /> Add
          </button>
        </form>
        <div className="row-wrap">
          {categories.map((c) => (
            <div
              key={c.id}
              className="badge badge-neutral"
              style={{ padding: '6px 12px', opacity: c.isArchived ? 0.6 : 1 }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: 99,
                  background: c.colorToken,
                }}
              />
              {editingCatId === c.id ? (
                <>
                  <input
                    type="text"
                    aria-label={`Rename ${c.name}`}
                    className="input"
                    style={{ padding: '2px 6px', fontSize: '0.8rem', width: 140 }}
                    value={editingCatName}
                    onChange={(e) => setEditingCatName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleRenameCategory(c.id);
                      } else if (e.key === 'Escape') {
                        setEditingCatId(null);
                      }
                    }}
                  />
                  <button
                    type="button"
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                    title="Save category name"
                    aria-label="Save category name"
                    onClick={() => void handleRenameCategory(c.id)}
                  >
                    <Check size={14} />
                  </button>
                  <button
                    type="button"
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                    title="Cancel rename"
                    aria-label="Cancel rename"
                    onClick={() => setEditingCatId(null)}
                  >
                    <X size={14} />
                  </button>
                </>
              ) : (
                <>
                  <span>{c.name}</span>
                  <button
                    type="button"
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                    title="Rename category"
                    aria-label={`Rename category ${c.name}`}
                    onClick={() => {
                      setEditingCatId(c.id);
                      setEditingCatName(c.name);
                    }}
                  >
                    <Edit2 size={13} />
                  </button>
                  <button
                    type="button"
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
                    title={c.isArchived ? 'Restore category' : 'Archive category'}
                    aria-label={
                      c.isArchived ? `Restore category ${c.name}` : `Archive category ${c.name}`
                    }
                    onClick={() =>
                      void categoryMutations.update.mutateAsync({
                        id: c.id,
                        payload: { isArchived: !c.isArchived },
                      })
                    }
                  >
                    {c.isArchived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Account & Session */}
      <div className="card stack-md">
        <div className="row-between">
          <div className="stack-xs">
            <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Account &amp; Security</h2>
            <span className="text-sm text-secondary">Signed in as {user?.email}</span>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => void logout()}>
            <LogOut size={16} /> Sign out
          </button>
        </div>

        <form onSubmit={handleChangePassword} className="grid-2">
          <div className="field-group">
            <label className="field-label" htmlFor="cp-current">
              Current Password
            </label>
            <input
              id="cp-current"
              type="password"
              className="input"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="cp-new">
              New Password (min 10 chars)
            </label>
            <input
              id="cp-new"
              type="password"
              className="input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <div>
            <button type="submit" className="btn btn-secondary">
              Update Password
            </button>
          </div>
        </form>
      </div>

      {/* Data Protection & Local Excel */}
      <div className="card stack-sm">
        <h2 style={{ margin: 0, fontSize: '1.125rem' }}>Data Protection &amp; Local Workbook</h2>
        <p className="text-sm text-secondary" style={{ margin: 0 }}>
          Your saved expenses are stored in PostgreSQL 17. Unsaved drafts may be stored locally in
          this browser. Local Excel permission status:{' '}
          <strong>{wbState?.status ?? 'Checking...'}</strong>.
        </p>
        <div>
          <Link to="/reports" className="btn btn-secondary">
            Go to Reports &amp; Backups
          </Link>
        </div>
      </div>

      {/* Clear All Data */}
      <form
        onSubmit={handleClearAllData}
        className="card stack-md"
        style={{ borderColor: 'var(--status-danger)' }}
      >
        <div className="row">
          <ShieldAlert size={20} color="var(--status-danger)" />
          <h2 style={{ margin: 0, fontSize: '1.125rem', color: 'var(--status-danger)' }}>
            Clear All Application Data
          </h2>
        </div>
        <p className="text-sm text-secondary" style={{ margin: 0 }}>
          Deletes your expenses, budgets, recurring templates, and custom categories from PostgreSQL
          while keeping your account. Download a JSON or Excel backup on{' '}
          <Link to="/reports" style={{ textDecoration: 'underline' }}>
            Reports
          </Link>{' '}
          first.
        </p>
        <div className="grid-2">
          <div className="field-group">
            <label className="field-label" htmlFor="clear-pass">
              Confirm Password
            </label>
            <input
              id="clear-pass"
              type="password"
              className="input"
              value={clearPassword}
              onChange={(e) => setClearPassword(e.target.value)}
            />
          </div>
          <div className="field-group">
            <label className="field-label" htmlFor="clear-typed">
              Type DELETE to confirm
            </label>
            <input
              id="clear-typed"
              type="text"
              className="input"
              value={clearTyped}
              onChange={(e) => setClearTyped(e.target.value)}
            />
          </div>
        </div>
        <div>
          <button
            type="submit"
            className="btn btn-danger"
            disabled={!clearPassword || clearTyped !== 'DELETE'}
          >
            Clear My Data
          </button>
        </div>
      </form>
    </div>
  );
}
