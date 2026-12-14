import express from "express";
import {
  register,
  login,
  logout,
  verifyEmail,
  resendVerification,
  forgotPassword,
  resetPassword,
  googleAuth,
} from "../controllers/authController.js";

import {
  validateRegister,
  validateLogin,
  validateEmailVerification,
  validateEmailVerificationMock,
  validateForgotPassword,
  validateResetPassword,
  validateGoogleAuth,
} from "../middleware/validator.js";

import { authMiddleware } from "../middleware/authMiddleware.js";
import { authLimiter } from "../middleware/rateLimiter.js";

const router = express.Router();

// Public auth routes (rate-limited)
router.post("/register", authLimiter, validateRegister, register);
router.post("/login", authLimiter, validateLogin, login);
router.post("/google", authLimiter, validateGoogleAuth, googleAuth);
router.post("/forgot-password", authLimiter, validateForgotPassword, forgotPassword);
router.post("/reset-password", authLimiter, validateResetPassword, resetPassword);

// Email verification
router.get("/verify-email", validateEmailVerification, verifyEmail);
router.post(
  "/resend-verification",
  authLimiter,
  validateEmailVerificationMock,
  resendVerification
);

// Protected
router.post("/logout", authMiddleware, logout);

export default router;
