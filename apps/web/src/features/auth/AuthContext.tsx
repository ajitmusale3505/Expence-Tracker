import type { ThemePreference, UserDto, UserSettingsDto } from '@tracker/shared';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiFetch, setCsrfToken, setUnauthorizedHandler } from '../../lib/api-client';

interface AuthContextValue {
  user: UserDto | null;
  settings: UserSettingsDto | null;
  setupAvailable: boolean | null;
  loading: boolean;
  effectiveTheme: 'light' | 'dark';
  refreshAuth: () => Promise<void>;
  setSessionData: (data: { user: UserDto; settings: UserSettingsDto; csrfToken: string }) => void;
  updateLocalSettings: (settings: UserSettingsDto) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function resolveTheme(pref: ThemePreference): 'light' | 'dark' {
  if (pref === 'light' || pref === 'dark') return pref;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserDto | null>(null);
  const [settings, setSettings] = useState<UserSettingsDto | null>(null);
  const [setupAvailable, setSetupAvailable] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [localThemeOverride, setLocalThemeOverride] = useState<ThemePreference | null>(() => {
    const saved = localStorage.getItem('tracker_theme');
    return saved === 'light' || saved === 'dark' || saved === 'system' ? saved : null;
  });

  const refreshAuth = useCallback(async () => {
    setLoading(true);
    try {
      const status = await apiFetch<{ setupAvailable: boolean }>('/api/auth/setup-status', {
        skipAuthRedirect: true,
      });
      setSetupAvailable(status.setupAvailable);

      if (status.setupAvailable) {
        setUser(null);
        setSettings(null);
        setCsrfToken(null);
        return;
      }

      try {
        const me = await apiFetch<{ user: UserDto; settings: UserSettingsDto; csrfToken: string }>(
          '/api/auth/me',
          { skipAuthRedirect: true }
        );
        setUser(me.user);
        setSettings(me.settings);
        setCsrfToken(me.csrfToken);
        localStorage.setItem('tracker_theme', me.settings.theme);
      } catch {
        setUser(null);
        setSettings(null);
        setCsrfToken(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      setCsrfToken(null);
    });
  }, []);

  const activePref = settings?.theme ?? localThemeOverride ?? 'system';
  const effectiveTheme = resolveTheme(activePref);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', effectiveTheme);
  }, [effectiveTheme]);

  const setSessionData = useCallback(
    (data: { user: UserDto; settings: UserSettingsDto; csrfToken: string }) => {
      setUser(data.user);
      setSettings(data.settings);
      setSetupAvailable(false);
      setCsrfToken(data.csrfToken);
      localStorage.setItem('tracker_theme', data.settings.theme);
    },
    []
  );

  const updateLocalSettings = useCallback((next: UserSettingsDto) => {
    setSettings(next);
    setLocalThemeOverride(next.theme);
    localStorage.setItem('tracker_theme', next.theme);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST', skipAuthRedirect: true });
    } finally {
      setUser(null);
      setSettings(null);
      setCsrfToken(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        settings,
        setupAvailable,
        loading,
        effectiveTheme,
        refreshAuth,
        setSessionData,
        updateLocalSettings,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
