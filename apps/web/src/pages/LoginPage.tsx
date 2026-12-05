import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema } from '@tracker/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import type { UserDto, UserSettingsDto } from '@tracker/shared';
import type { z } from 'zod';
import { useAuth } from '../features/auth/AuthContext';
import { ApiClientError, apiFetch } from '../lib/api-client';

type LoginFormValues = z.infer<typeof loginSchema>;

export function LoginPage() {
  const { user, setupAvailable, loading, setSessionData } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  if (!loading && setupAvailable) return <Navigate to="/setup" replace />;
  if (!loading && user) {
    const target = (location.state as { from?: string } | null)?.from ?? '/';
    return <Navigate to={target} replace />;
  }

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const res = await apiFetch<{ user: UserDto; settings: UserSettingsDto; csrfToken: string }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify(values),
          skipAuthRedirect: true,
        }
      );
      setSessionData(res);
      const target = (location.state as { from?: string } | null)?.from ?? '/';
      navigate(target, { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiClientError ? err.message : 'Unable to sign in.');
    }
  };

  return (
    <div className="auth-page">
      <div className="card auth-card stack-md">
        <div className="stack-xs">
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>Sign in to Tracker</h1>
          <p className="text-sm text-secondary" style={{ margin: 0 }}>
            Access your personal expenses backed by PostgreSQL.
          </p>
        </div>

        {serverError && (
          <div role="alert" className="badge badge-danger" style={{ borderRadius: 8, padding: 10 }}>
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="stack-md" noValidate>
          <div className="field-group">
            <label className="field-label" htmlFor="login-email">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              className="input"
              {...register('email')}
            />
            {errors.email && <span className="field-error">{errors.email.message}</span>}
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="login-password">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              className="input"
              {...register('password')}
            />
            {errors.password && <span className="field-error">{errors.password.message}</span>}
          </div>

          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
