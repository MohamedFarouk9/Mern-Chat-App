import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { CheckCircle2, XCircle, Loader2, MailCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AuthCardLayout } from '../components/common/AuthCardLayout';

/**
 * PulseMesh Email Verification Landing Page.
 */
export const VerifyEmail = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const { verifyEmailToken } = useAuth();

  const [status, setStatus] = useState(token ? 'verifying' : 'error');
  const [message, setMessage] = useState(
    token ? '' : 'No verification token provided.'
  );

  useEffect(() => {
    if (!token) return;

    let cancelled = false;
    verifyEmailToken(token).then((result) => {
      if (cancelled) return;
      if (result.success) {
        setStatus('success');
        setMessage(result.message || 'Email verified successfully!');
      } else {
        setStatus('error');
        setMessage(result.message);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [token, verifyEmailToken]);

  return (
    <AuthCardLayout icon={<MailCheck size={22} />} title="Email Verification">
      <div className="text-center py-4">
        {status === 'verifying' && (
          <div className="flex flex-col items-center gap-4">
            <Loader2 size={44} className="text-[var(--primary)] animate-spin" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Verifying Email...
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Please wait while we verify your email address.
            </p>
          </div>
        )}

        {status === 'success' && (
          <div className="flex flex-col items-center gap-4">
            <CheckCircle2 size={44} className="text-[var(--success)]" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Verification Successful!
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">{message}</p>
            <Link
              to="/login"
              className="btn-primary inline-block no-underline mt-2 text-center"
            >
              Proceed to Login
            </Link>
          </div>
        )}

        {status === 'error' && (
          <div className="flex flex-col items-center gap-4">
            <XCircle size={44} className="text-[var(--danger)]" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              Verification Failed
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">{message}</p>
            <Link
              to="/login"
              className="btn-secondary inline-block no-underline mt-2"
            >
              Back to Login
            </Link>
          </div>
        )}
      </div>
    </AuthCardLayout>
  );
};
