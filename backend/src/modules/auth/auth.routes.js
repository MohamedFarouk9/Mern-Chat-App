// Authentication Router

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
} from "./auth.controller.js";
import {
  validateRegister,
  validateLogin,
  validateEmailVerification,
  validateEmailVerificationMock,
  validateForgotPassword,
  validateResetPassword,
  validateGoogleAuth,
} from "../../shared/middleware/validator.js";
import { authMiddleware } from "../../shared/middleware/authMiddleware.js";
import { authLimiter } from "../../shared/middleware/rateLimiter.js";

const router = express.Router();

router.post("/register", authLimiter, validateRegister, register);
router.post("/login", authLimiter, validateLogin, login);
router.post("/google", authLimiter, validateGoogleAuth, googleAuth);
router.post("/forgot-password", authLimiter, validateForgotPassword, forgotPassword);
router.post("/reset-password", authLimiter, validateResetPassword, resetPassword);

router.get("/verify-email", validateEmailVerification, verifyEmail);
router.post(
  "/resend-verification",
  authLimiter,
  validateEmailVerificationMock,
  resendVerification
);

router.post("/logout", authMiddleware, logout);

export default router;
