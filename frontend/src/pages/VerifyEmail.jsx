import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { CheckCircle2, XCircle, Loader2 } from 'lucide-react';

export const VerifyEmail = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const navigate = useNavigate();
  const { verifyEmailToken } = useAuth();

  const [status, setStatus] = useState('verifying'); // verifying, success, error
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setMessage('No verification token provided.');
      return;
    }

    const verifyToken = async () => {
      const result = await verifyEmailToken(token);
      if (result.success) {
        setStatus('success');
        setMessage(result.message || 'Email verified successfully!');
      } else {
        setStatus('error');
        setMessage(result.message);
      }
    };

    verifyToken();
  }, [token]);

  return (
    <div className="auth-page">
      <div className="auth-card" style={{ textAlign: 'center' }}>
        {status === 'verifying' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
            <Loader2 size={48} color="var(--primary)" className="animate-spin" />
            <h2>Verifying Email...</h2>
            <p className="text-muted">Please wait while we verify your email address.</p>
          </div>
        )}

        {status === 'success' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
            <CheckCircle2 size={48} color="var(--success)" />
            <h2>Verification Successful!</h2>
            <p className="text-muted">{message}</p>
            <Link to="/login" className="btn-primary" style={{ display: 'inline-block', textDecoration: 'none', marginTop: '16px' }}>
              Proceed to Login
            </Link>
          </div>
        )}

        {status === 'error' && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
            <XCircle size={48} color="var(--danger)" />
            <h2>Verification Failed</h2>
            <p className="text-muted">{message}</p>
            <Link to="/login" className="btn-secondary" style={{ display: 'inline-block', textDecoration: 'none', marginTop: '16px' }}>
              Back to Login
            </Link>
          </div>
        )}
      </div>
    </div>
  );
};
