import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { MessageCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { AuthCardLayout } from '../components/common/AuthCardLayout';
import { PasswordField } from '../components/common/PasswordField';

/**
 * PulseMesh Login Page.
 */
export const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);

    const result = await login(email, password);
    if (result.success) {
      toast.success('Welcome back!');
      navigate('/chat');
    } else {
      toast.error(result.message);
    }

    setLoading(false);
  };

  return (
    <AuthCardLayout
      icon={<MessageCircle size={22} />}
      title="PulseMesh"
      subtitle="Sign in to continue your conversations"
      footer={
        <>
          Don&apos;t have an account?{' '}
          <Link to="/register" className="auth-link">
            Create one
          </Link>
        </>
      }
    >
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

        <PasswordField
          label="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          labelRight={
            <Link to="/forgot-password" className="auth-link text-xs">
              Forgot password?
            </Link>
          }
        />

        <button type="submit" disabled={loading} className="btn-primary mt-2">
          {loading ? (
            <span className="flex items-center justify-center gap-2">
              <span className="typing-dots">
                <span />
                <span />
                <span />
              </span>
              Signing in...
            </span>
          ) : (
            'Sign In'
          )}
        </button>
      </form>
    </AuthCardLayout>
  );
};
