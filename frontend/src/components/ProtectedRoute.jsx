import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

/**
 * Route guard ensuring unauthenticated users are redirected to `/login`
 * while displaying a branded loading state during initial token verification.
 *
 * @param {{ children: import("react").ReactNode }} props
 */
export const ProtectedRoute = ({ children }) => {
  const { token, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-[var(--bg-deep)] text-[var(--text-secondary)] gap-3">
        <div className="w-10 h-10 rounded-xl bg-[var(--primary)] animate-pulse flex items-center justify-center text-white font-bold">
          PM
        </div>
        <p className="text-xs font-medium">Verifying session...</p>
      </div>
    );
  }

  if (!token) return <Navigate to="/login" replace />;

  return children;
};
