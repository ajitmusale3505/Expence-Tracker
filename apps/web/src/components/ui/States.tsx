import type { ReactNode } from 'react';

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="card stack-md" style={{ textAlign: 'center', padding: '36px 24px' }}>
      <div className="stack-xs">
        <h2 style={{ margin: 0, fontSize: '1.125rem' }}>{title}</h2>
        <p className="text-sm text-secondary" style={{ margin: '0 auto', maxWidth: 460 }}>
          {description}
        </p>
      </div>
      {action && <div style={{ display: 'flex', justifyContent: 'center' }}>{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="card stack-sm"
      style={{ borderColor: 'var(--status-danger)' }}
    >
      <strong style={{ color: 'var(--status-danger)' }}>Unable to load data</strong>
      <p className="text-sm text-secondary" style={{ margin: 0 }}>
        {message}
      </p>
      {onRetry && (
        <div>
          <button type="button" className="btn btn-secondary" onClick={onRetry}>
            Retry
          </button>
        </div>
      )}
    </div>
  );
}

export function LoadingSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="card stack-sm" aria-busy="true" aria-label="Loading content">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          style={{
            height: 18,
            borderRadius: 6,
            background: 'var(--bg-surface-muted)',
            width: i === 0 ? '60%' : i === rows - 1 ? '40%' : '90%',
          }}
        />
      ))}
    </div>
  );
}
