import {
  BarChart3,
  FileSpreadsheet,
  LayoutDashboard,
  ListOrdered,
  Menu,
  Moon,
  Plus,
  Repeat,
  Settings,
  Sun,
  Wallet,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useHealthQuery } from '../../features/api/hooks';
import { useAuth } from '../../features/auth/AuthContext';
import { apiFetch } from '../../lib/api-client';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/transactions', label: 'Transactions', icon: ListOrdered },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/budgets', label: 'Budgets', icon: Wallet },
  { to: '/recurring', label: 'Recurring', icon: Repeat },
  { to: '/reports', label: 'Reports & Excel', icon: FileSpreadsheet },
  { to: '/settings', label: 'Settings', icon: Settings },
] as const;

export function AppShell() {
  const { effectiveTheme, settings, updateLocalSettings } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const healthQuery = useHealthQuery();

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const apiConnected = healthQuery.data?.database === 'connected' && !healthQuery.isError;

  const toggleTheme = async () => {
    const nextTheme = effectiveTheme === 'dark' ? 'light' : 'dark';
    if (settings) {
      updateLocalSettings({ ...settings, theme: nextTheme });
      try {
        await apiFetch('/api/settings', {
          method: 'PATCH',
          body: JSON.stringify({ theme: nextTheme }),
        });
      } catch {
        // Applied locally; server retry on next settings update
      }
    }
  };

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Main Navigation">
        <Link to="/" className="sidebar-brand">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          <span>Tracker</span>
        </Link>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={'end' in item ? item.end : false}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                <Icon size={18} aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div style={{ marginTop: 'auto' }} className="stack-sm">
          <span className={`badge ${apiConnected ? 'badge-success' : 'badge-danger'}`}>
            {apiConnected ? 'PostgreSQL Connected' : 'API / DB Unreachable'}
          </span>
          <span className="text-xs text-muted">
            Your saved expenses are stored in PostgreSQL. Unsaved drafts may be stored in this
            browser.
          </span>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="row-wrap">
            <span className="badge badge-neutral">{settings?.currency ?? 'INR'}</span>
            <span className="text-sm text-secondary topbar-tz">{settings?.timezone ?? 'Asia/Kolkata'}</span>
            <span
              className={`badge ${browserOnline && apiConnected ? 'badge-success' : 'badge-warning'}`}
            >
              {browserOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
              <span>
                {!browserOnline
                  ? 'Offline'
                  : apiConnected
                    ? 'Online · DB Ready'
                    : 'Online · API Unreachable'}
              </span>
            </span>
          </div>

          <div className="row">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={toggleTheme}
              aria-label={`Switch to ${effectiveTheme === 'dark' ? 'light' : 'dark'} theme`}
              title="Toggle theme"
            >
              {effectiveTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <Link to="/expenses/new" className="btn btn-primary">
              <Plus size={16} aria-hidden="true" />
              <span>Add Expense</span>
            </Link>
          </div>
        </header>

        {(!browserOnline || !apiConnected) && (
          <div
            role="status"
            style={{
              padding: '10px 24px',
              background: 'var(--status-warning-bg)',
              color: 'var(--status-warning)',
              fontSize: '0.875rem',
              fontWeight: 600,
            }}
          >
            Cannot reach PostgreSQL backend right now. Existing saved records are safe on the
            server; new entries can be kept as local drafts labeled &ldquo;Draft — not saved to
            PostgreSQL&rdquo;.
          </div>
        )}

        <main className="main-content">
          <Outlet />
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Mobile Navigation">
        {NAV_ITEMS.slice(0, 4).map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={'end' in item ? item.end : false}
              className={({ isActive }) => `mobile-nav-item${isActive ? ' active' : ''}`}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
        <button
          type="button"
          className="mobile-nav-item"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          aria-label="More destinations"
        >
          {moreOpen ? <X size={18} /> : <Menu size={18} />}
          <span>More</span>
        </button>
      </nav>

      {moreOpen && (
        <div
          className="card"
          style={{
            position: 'fixed',
            bottom: 68,
            right: 12,
            zIndex: 40,
            minWidth: 200,
          }}
        >
          <div className="stack-xs">
            {NAV_ITEMS.slice(4).map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
                  onClick={() => setMoreOpen(false)}
                >
                  <Icon size={16} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
