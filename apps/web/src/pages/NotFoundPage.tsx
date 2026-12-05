import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <div className="card stack-md">
      <h1 style={{ margin: 0 }}>Page not found</h1>
      <p className="text-secondary" style={{ margin: 0 }}>
        The page you requested does not exist.
      </p>
      <div>
        <Link to="/" className="btn btn-primary">
          Return to Overview
        </Link>
      </div>
    </div>
  );
}
