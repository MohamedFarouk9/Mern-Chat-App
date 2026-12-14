import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '../api/axios';

const AuthContext = createContext();

function extractErrorMessage(error, fallback) {
  const data = error?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    return data.errors[0].message || data.message || fallback;
  }
  return data?.message || fallback;
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  const verifyToken = useCallback(async () => {
    try {
      const res = await api.get('/api/user/profile');
      setUser(res.data.profile);
    } catch {
      localStorage.removeItem('token');
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const storedToken = localStorage.getItem('token');
    if (storedToken) {
      setToken(storedToken);
      verifyToken();
    } else {
      setLoading(false);
    }

    const handleUnauthorized = () => {
      setToken(null);
      setUser(null);
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, [verifyToken]);

  const register = async (email, password, confirmPassword, firstName, lastName, username) => {
    try {
      const res = await api.post('/api/auth/register', {
        email,
        password,
        confirmPassword,
        firstName,
        lastName,
        username,
      });
      return { success: true, message: res.data.message };
    } catch (error) {
      return {
        success: false,
        message: extractErrorMessage(error, 'Registration failed'),
      };
    }
  };

  const login = async (email, password) => {
    try {
      const res = await api.post('/api/auth/login', {
        email,
        password,
      });
      const { token: newToken, user: userData } = res.data;
      localStorage.setItem('token', newToken);
      setToken(newToken);

      if (userData) {
        setUser(userData);
      } else {
        const profileRes = await api.get('/api/user/profile');
        setUser(profileRes.data.profile);
      }

      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: extractErrorMessage(error, 'Login failed'),
      };
    }
  };

  const logout = () => {
    const currentToken = localStorage.getItem('token');
    if (currentToken) {
      api.post('/api/auth/logout').catch(() => {});
    }
    localStorage.removeItem('token');
    setToken(null);
    setUser(null);
  };

  const forgotPassword = async (email) => {
    try {
      await api.post('/api/auth/forgot-password', { email });
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: extractErrorMessage(error, 'Failed to send reset link'),
      };
    }
  };

  const resetPassword = async (resetToken, password, confirmPassword) => {
    try {
      await api.post('/api/auth/reset-password', {
        token: resetToken,
        newPassword: password,
        confirmPassword,
      });
      return { success: true };
    } catch (error) {
      return {
        success: false,
        message: extractErrorMessage(error, 'Failed to reset password'),
      };
    }
  };

  const verifyEmailToken = async (verificationToken) => {
    try {
      const res = await api.get(`/api/auth/verify-email?token=${encodeURIComponent(verificationToken)}`);
      return { success: true, message: res.data.message };
    } catch (error) {
      return {
        success: false,
        message: extractErrorMessage(error, 'Verification failed.'),
      };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        register,
        login,
        logout,
        forgotPassword,
        resetPassword,
        verifyEmailToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
};
