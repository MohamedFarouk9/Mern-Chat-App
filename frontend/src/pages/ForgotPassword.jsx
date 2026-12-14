import { useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AuthCardLayout } from '../components/common/AuthCardLayout';

/**
 * PulseMesh Password Reset Request Page.
 */
export const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const { forgotPassword } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    const result = await forgotPassword(email);
    if (result.success) {
      setSubmitted(true);
      toast.success('Password reset link sent!');
    } else {
      toast.error(result.message);
    }

    setLoading(false);
  };

  return (
    <AuthCardLayout
      icon={<KeyRound size={22} />}
      title="Reset Password"
      subtitle={
        !submitted
          ? "Enter your email and we'll send you a link to reset your password."
          : undefined
      }
      footer={
        <>
          Remember your password?{' '}
          <Link to="/login" className="auth-link">
            Back to login
          </Link>
        </>
      }
    >
      {!submitted ? (
        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label>Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-field"
              placeholder="you@example.com"
              required
            />
          </div>

          <button type="submit" disabled={loading} className="btn-primary">
            {loading ? 'Sending...' : 'Send Reset Link'}
          </button>
        </form>
      ) : (
        <div className="text-center py-4 space-y-4">
          <h3 className="text-base font-bold text-[var(--text-primary)]">
            Check your email
          </h3>
          <p className="text-sm text-[var(--text-secondary)]">
            We&apos;ve sent a password reset link to <strong>{email}</strong>.
          </p>
          <button
            type="button"
            onClick={() => setSubmitted(false)}
            className="btn-secondary"
          >
            Try another email
          </button>
        </div>
      )}
    </AuthCardLayout>
  );
};
