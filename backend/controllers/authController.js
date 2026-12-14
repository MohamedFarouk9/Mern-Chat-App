import { HTTP_STATUS, SUCCESS_MESSAGES } from "../config/constants.js";
import * as authService from "../services/authService.js";

export const register = async (req, res, next) => {
  try {
    const result = await authService.registerUser(req.body);
    return res
      .status(HTTP_STATUS.CREATED)
      .json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

export const login = async (req, res, next) => {
  try {
    const result = await authService.loginUser(req.body);
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

export const logout = (req, res) => {
  return res.json({ success: true, message: SUCCESS_MESSAGES.LOGOUT_SUCCESS });
};

export const verifyEmail = async (req, res, next) => {
  try {
    const { token } = req.validatedQuery || req.query;
    const result = await authService.verifyEmailToken(token);
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

export const resendVerification = async (req, res, next) => {
  try {
    const { email } = req.body;
    const result = await authService.resendVerificationEmail(email);
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

export const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    const result = await authService.requestPasswordReset(email);
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

export const resetPassword = async (req, res, next) => {
  try {
    const result = await authService.resetUserPassword(req.body);
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

export const googleAuth = async (req, res, next) => {
  try {
    const { googleToken } = req.body;
    const result = await authService.authenticateWithGoogle(googleToken);
    return res.json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};
