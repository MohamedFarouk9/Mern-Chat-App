import { useState, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AuthCardLayout } from '../components/common/AuthCardLayout';
import { PasswordField } from '../components/common/PasswordField';

/**
 * PulseMesh Password Reset Completion Page.
 */
export const ResetPassword = () => {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const { resetPassword } = useAuth();

  useEffect(() => {
    if (!token) {
      toast.error('Invalid or missing reset token');
      navigate('/login');
    }
  }, [token, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    setLoading(true);
    const result = await resetPassword(token, password, confirmPassword);

    if (result.success) {
      toast.success('Password has been reset successfully!');
      navigate('/login');
    } else {
      toast.error(result.message);
    }

    setLoading(false);
  };

  if (!token) return null;

  return (
    <AuthCardLayout
      icon={<Lock size={22} />}
      title="New Password"
      subtitle="Enter your new password below."
      footer={
        <Link to="/login" className="auth-link">
          Cancel and back to login
        </Link>
      }
    >
      <form onSubmit={handleSubmit}>
        <PasswordField
          label="New Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          showStrength
        />

        <PasswordField
          label="Confirm New Password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />

        <button type="submit" disabled={loading} className="btn-primary">
          {loading ? 'Resetting...' : 'Reset Password'}
        </button>
      </form>
    </AuthCardLayout>
  );
};
