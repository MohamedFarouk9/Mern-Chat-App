import { Link } from 'react-router-dom';
import { Compass, ArrowLeft } from 'lucide-react';

/**
 * Fallback 404 Route View providing a clean recovery link back into the PulseMesh workspace.
 *
 * @returns {import('react').ReactElement}
 */
export const NotFound = () => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--bg-deep)] p-6 text-center">
      <div className="max-w-md w-full bg-[var(--bg-card)] border border-[var(--border)] rounded-3xl p-8 shadow-2xl space-y-5 animate-fade-in">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-[var(--primary-light)] text-[var(--primary)] flex items-center justify-center">
          <Compass size={32} />
        </div>
        <div className="space-y-2">
          <p className="text-xs font-mono uppercase tracking-widest text-[var(--primary)]">
            404 · Route Not Found
          </p>
          <h1 className="text-2xl font-extrabold text-[var(--text-primary)]">
            Channel Disconnected
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            The PulseMesh route you requested does not exist or has moved.
          </p>
        </div>

        <Link
          to="/chat"
          className="btn-primary inline-flex items-center justify-center gap-2"
        >
          <ArrowLeft size={16} />
          Back to Workspace
        </Link>
      </div>
    </div>
  );
};
