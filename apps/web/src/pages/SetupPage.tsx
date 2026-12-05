import { zodResolver } from '@hookform/resolvers/zod';
import { setupAccountSchema } from '@tracker/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate } from 'react-router-dom';
import type { UserDto, UserSettingsDto } from '@tracker/shared';
import type { z } from 'zod';
import { useAuth } from '../features/auth/AuthContext';
import { ApiClientError, apiFetch } from '../lib/api-client';

type SetupFormValues = z.infer<typeof setupAccountSchema>;

export function SetupPage() {
  const { user, setupAvailable, loading, setSessionData } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SetupFormValues>({
    resolver: zodResolver(setupAccountSchema),
    defaultValues: { email: '', displayName: 'Owner', password: '' },
  });

  if (!loading && user) return <Navigate to="/" replace />;
  if (!loading && setupAvailable === false) return <Navigate to="/login" replace />;

  const onSubmit = async (values: SetupFormValues) => {
    setServerError(null);
    try {
      const res = await apiFetch<{ user: UserDto; settings: UserSettingsDto; csrfToken: string }>(
        '/api/auth/setup',
        {
          method: 'POST',
          body: JSON.stringify(values),
          skipAuthRedirect: true,
        }
      );
      setSessionData(res);
      navigate('/', { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiClientError ? err.message : 'Unable to complete setup.');
    }
  };

  return (
    <div className="auth-page">
      <div className="card auth-card stack-md">
        <div className="stack-xs">
          <h1 style={{ margin: 0, fontSize: '1.5rem' }}>First-Run Owner Setup</h1>
          <p className="text-sm text-secondary" style={{ margin: 0 }}>
            Create your private account. Once created, public setup is permanently disabled and all
            saved expenses are stored in PostgreSQL 17.
          </p>
        </div>

        {serverError && (
          <div role="alert" className="badge badge-danger" style={{ borderRadius: 8, padding: 10 }}>
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="stack-md" noValidate>
          <div className="field-group">
            <label className="field-label" htmlFor="setup-email">
              Email
            </label>
            <input id="setup-email" type="email" className="input" {...register('email')} />
            {errors.email && <span className="field-error">{errors.email.message}</span>}
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="setup-name">
              Display Name
            </label>
            <input id="setup-name" type="text" className="input" {...register('displayName')} />
            {errors.displayName && (
              <span className="field-error">{errors.displayName.message}</span>
            )}
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="setup-password">
              Password (minimum 10 characters)
            </label>
            <input
              id="setup-password"
              type="password"
              autoComplete="new-password"
              className="input"
              {...register('password')}
            />
            {errors.password && <span className="field-error">{errors.password.message}</span>}
          </div>

          <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
            {isSubmitting ? 'Creating owner account...' : 'Create Owner Account'}
          </button>
        </form>
      </div>
    </div>
  );
}
