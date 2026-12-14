// Authentication HTTP Controller (Thin adapter delegating to auth.service.js)

import { HTTP_STATUS, SUCCESS_MESSAGES } from "../../config/constants.js";
import * as authService from "./auth.service.js";

/**
 * Handles POST /api/auth/register.
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export const register = async (req, res, next) => {
  try {
    const result = await authService.registerUser(req.body);
    return res.status(HTTP_STATUS.CREATED).json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles POST /api/auth/login.
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export const login = async (req, res, next) => {
  try {
    const result = await authService.loginUser(req.body);
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles POST /api/auth/logout.
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 */
export const logout = (req, res) => {
  return res.json({ success: true, message: SUCCESS_MESSAGES.LOGOUT_SUCCESS });
};

/**
 * Handles GET /api/auth/verify-email using Express 5 safe `req.validatedQuery`.
 * @param {import("express").Request & { validatedQuery?: any }} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export const verifyEmail = async (req, res, next) => {
  try {
    const { token } = req.validatedQuery || req.query;
    const result = await authService.verifyEmailToken(String(token));
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles POST /api/auth/resend-verification.
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export const resendVerification = async (req, res, next) => {
  try {
    const result = await authService.resendVerificationEmail(req.body.email);
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles POST /api/auth/forgot-password.
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export const forgotPassword = async (req, res, next) => {
  try {
    const result = await authService.requestPasswordReset(req.body.email);
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles POST /api/auth/reset-password.
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export const resetPassword = async (req, res, next) => {
  try {
    const result = await authService.resetUserPassword(req.body);
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

/**
 * Handles POST /api/auth/google.
 * @param {import("express").Request} req
 * @param {import("express").Response} res
 * @param {import("express").NextFunction} next
 */
export const googleAuth = async (req, res, next) => {
  try {
    const result = await authService.authenticateWithGoogle(req.body.googleToken);
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};
