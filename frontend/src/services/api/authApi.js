/**
 * Authentication & Profile API Repository (Dependency Inversion Principle)
 * Abstracts REST transport details from React components and contexts.
 */

import api from '../../api/axios';

/**
 * Authenticates a user via email & password.
 * @param {{ email: string, password: string }} credentials
 * @returns {Promise<{ success: boolean, token: string, user?: object }>}
 */
export const login = async (credentials) => {
  const { data } = await api.post('/api/auth/login', credentials);
  return data;
};

/**
 * Registers a new local user account.
 * @param {{ email: string, password: string, confirmPassword: string, firstName: string, lastName: string, username: string }} payload
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export const register = async (payload) => {
  const { data } = await api.post('/api/auth/register', payload);
  return data;
};

/**
 * Notifies backend of logout (stateless token cleanup handled on client).
 * @returns {Promise<void>}
 */
export const logout = async () => {
  await api.post('/api/auth/logout');
};

/**
 * Requests a password reset email.
 * @param {string} email
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export const forgotPassword = async (email) => {
  const { data } = await api.post('/api/auth/forgot-password', { email });
  return data;
};

/**
 * Completes password reset using a reset JWT.
 * @param {{ token: string, newPassword: string, confirmPassword: string }} payload
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export const resetPassword = async (payload) => {
  const { data } = await api.post('/api/auth/reset-password', payload);
  return data;
};

/**
 * Verifies a user's email token from the verification link.
 * @param {string} verificationToken
 * @returns {Promise<{ success: boolean, message: string }>}
 */
export const verifyEmail = async (verificationToken) => {
  const { data } = await api.get(
    `/api/auth/verify-email?token=${encodeURIComponent(verificationToken)}`
  );
  return data;
};

/**
 * Fetches the authenticated user's profile.
 * @returns {Promise<{ success: boolean, profile: object }>}
 */
export const getProfile = async () => {
  const { data } = await api.get('/api/user/profile');
  return data;
};

/**
 * Updates mutable profile fields (firstName, lastName, bio, profileImage).
 * @param {{ firstName?: string, lastName?: string, bio?: string, profileImage?: string | null }} payload
 * @returns {Promise<{ success: boolean, message: string, profile: object }>}
 */
export const updateProfile = async (payload) => {
  const { data } = await api.put('/api/user/profile', payload);
  return data;
};
