import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import * as authApi from '../services/api/authApi';
import { AUDIT_CATEGORIES, logAudit } from '../core/audit/auditLogger';
import { APP_EVENTS, eventBus } from '../core/events/eventBus';
import { appStorage, STORAGE_KEYS } from '../core/storage/storageAdapter';
import { useChatStore } from '../stores/chatStore';

const AuthContext = createContext();

/**
 * Extracts a clean user-facing validation or API message from Axios errors.
 *
 * @param {any} error - Thrown Axios or CircuitOpenError.
 * @param {string} fallback - Fallback display message.
 * @returns {string}
 */
function extractErrorMessage(error, fallback) {
  if (error?.isCircuitOpen) return error.message;
  const data = error?.response?.data;
  if (Array.isArray(data?.errors) && data.errors.length > 0) {
    return data.errors[0].message || data.message || fallback;
  }
  return data?.message || fallback;
}

/**
 * Provides authenticated user state, token lifecycle, and auth repository actions.
 * @param {{ children: import("react").ReactNode }} props
 */
export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  const verifySession = useCallback(async () => {
    try {
      const data = await authApi.getProfile();
      setUser(data.profile);
    } catch {
      appStorage.remove(STORAGE_KEYS.TOKEN);
      setToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const storedToken = appStorage.get(STORAGE_KEYS.TOKEN);
    if (storedToken) {
      setToken(storedToken);
      verifySession();
    } else {
      setLoading(false);
    }

    return eventBus.on(APP_EVENTS.AUTH_UNAUTHORIZED, () => {
      setToken(null);
      setUser(null);
      useChatStore.getState().resetChatState();
    });
  }, [verifySession]);

  const register = async (
    email,
    password,
    confirmPassword,
    firstName,
    lastName,
    username
  ) => {
    try {
      const data = await authApi.register({
        email,
        password,
        confirmPassword,
        firstName,
        lastName,
        username,
      });
      logAudit({
        category: AUDIT_CATEGORIES.AUTH,
        action: 'USER_REGISTERED',
        status: 'success',
        meta: { email },
      });
      return { success: true, message: data.message };
    } catch (error) {
      return {
        success: false,
        message: extractErrorMessage(error, 'Registration failed'),
      };
    }
  };

  const login = async (email, password) => {
    try {
      const data = await authApi.login({ email, password });
      appStorage.set(STORAGE_KEYS.TOKEN, data.token);
      setToken(data.token);

      if (data.user) {
        setUser(data.user);
      } else {
        const profileData = await authApi.getProfile();
        setUser(profileData.profile);
      }

      logAudit({
        category: AUDIT_CATEGORIES.AUTH,
        action: 'USER_LOGGED_IN',
        status: 'success',
        actorId: data.user?._id,
        meta: { email },
      });
      return { success: true };
    } catch (error) {
      logAudit({
        category: AUDIT_CATEGORIES.AUTH,
        action: 'LOGIN_FAILED',
        status: 'warn',
        meta: { email, reason: extractErrorMessage(error, 'Login failed') },
      });
      return {
        success: false,
        message: extractErrorMessage(error, 'Login failed'),
      };
    }
  };

  const logout = () => {
    const currentToken = appStorage.get(STORAGE_KEYS.TOKEN);
    if (currentToken) {
      authApi.logout().catch(() => {});
    }
    logAudit({
      category: AUDIT_CATEGORIES.AUTH,
      action: 'USER_LOGGED_OUT',
      status: 'info',
      actorId: user?._id,
    });
    appStorage.remove(STORAGE_KEYS.TOKEN);
    setToken(null);
    setUser(null);
    useChatStore.getState().resetChatState();
  };

  const forgotPassword = async (email) => {
    try {
      await authApi.forgotPassword(email);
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
      await authApi.resetPassword({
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
      const data = await authApi.verifyEmail(verificationToken);
      return { success: true, message: data.message };
    } catch (error) {
      return {
        success: false,
        message: extractErrorMessage(error, 'Verification failed.'),
      };
    }
  };

  const updateUserProfile = useCallback((updatedProfile) => {
    setUser((prev) => ({ ...(prev || {}), ...updatedProfile }));
  }, []);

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
        updateUserProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

/**
 * Hook returning the authentication context.
 */
export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
};
