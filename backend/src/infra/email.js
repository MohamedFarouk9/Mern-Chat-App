// Transactional Email Service (Nodemailer / Mock Transport)
// Lazily reads environment credentials so ESM import order never yields undefined config.

import nodemailer from "nodemailer";
import logger from "./logger.js";

/** @type {import("nodemailer").Transporter | { sendMail: (opts: any) => Promise<{ messageId: string }> } | null} */
let cachedTransporter = null;

/**
 * Lazily initializes and caches the email transporter based on EMAIL_MODE.
 *
 * @returns {import("nodemailer").Transporter | { sendMail: (opts: any) => Promise<{ messageId: string }> }}
 */
function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  const { EMAIL_USER, EMAIL_PASSWORD, EMAIL_MODE } = process.env;
  if (EMAIL_MODE === "real") {
    cachedTransporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: EMAIL_USER,
        pass: EMAIL_PASSWORD,
      },
    });
  } else {
    cachedTransporter = {
      sendMail: async (mailOptions) => {
        logger.info("📧 Mock email sent", {
          to: mailOptions.to,
          subject: mailOptions.subject,
        });
        return { messageId: "mock-" + Date.now() };
      },
    };
  }

  return cachedTransporter;
}

/**
 * Formats the From header with display name when configured.
 *
 * @returns {string}
 */
function getSenderAddress() {
  const { EMAIL_USER, EMAIL_FROM_NAME } = process.env;
  const displayName = EMAIL_FROM_NAME || "PulseMesh";
  if (EMAIL_USER) {
    return `"${displayName}" <${EMAIL_USER}>`;
  }
  return `"${displayName}" <noreply@pulsemesh.local>`;
}

/**
 * Resolves frontend base URL lazily for email links.
 *
 * @returns {string}
 */
function getFrontendUrl() {
  return process.env.FRONTEND_URL || "http://localhost:3000";
}

/**
 * Sends an account verification email containing a time-limited verification JWT link.
 *
 * @param {string} email - Recipient email address.
 * @param {string} token - Signed verification JWT.
 * @returns {Promise<void>}
 */
export const sendVerificationEmail = async (email, token) => {
  try {
    const verificationLink = `${getFrontendUrl()}/verify-email?token=${token}`;

    const mailOptions = {
      from: getSenderAddress(),
      to: email,
      subject: "Verify your PulseMesh email address",
      html: `<p>Welcome to PulseMesh! Please click the link below to verify your email address:</p>
             <a href="${verificationLink}">Verify Email</a>
             <p>This link will expire in 24 hours.</p>`,
    };

    await getTransporter().sendMail(mailOptions);
    logger.info("Verification email sent", { email });
  } catch (error) {
    logger.error("Failed to send verification email", error);
    throw new Error("Failed to send verification email");
  }
};

/**
 * Sends a password reset email containing a 1-hour reset JWT link.
 *
 * @param {string} email - Recipient email address.
 * @param {string} token - Signed reset JWT.
 * @returns {Promise<void>}
 */
export const sendResetEmail = async (email, token) => {
  try {
    const resetLink = `${getFrontendUrl()}/reset-password?token=${token}`;

    const mailOptions = {
      from: getSenderAddress(),
      to: email,
      subject: "Reset your PulseMesh password",
      html: `
        <h2>Password Reset Request</h2>
        <p>Click the link below to reset your password:</p>
        <a href="${resetLink}">Reset Password</a>
        <p>Link expires in 1 hour.</p>
        <p>If you didn't request this, ignore this email.</p>
      `,
    };

    await getTransporter().sendMail(mailOptions);
    logger.info("Password reset email sent", { email });
  } catch (error) {
    logger.error("Failed to send password reset email", error);
    throw new Error("Failed to send password reset email");
  }
};

/**
 * Sends a notification digest email to offline users.
 *
 * @param {string} email - Recipient email address.
 * @param {{ message?: string }} notifications - Notification summary payload.
 * @returns {Promise<void>}
 */
export const sendNotificationEmail = async (email, notifications) => {
  try {
    const mailOptions = {
      from: getSenderAddress(),
      to: email,
      subject: "You have new notifications on PulseMesh",
      html: `
        <h2>You have a new notification</h2>
        <p>${notifications?.message || "Check PulseMesh for details."}</p>
      `,
    };
    await getTransporter().sendMail(mailOptions);
    logger.info("Notification email sent", { email });
  } catch (error) {
    logger.error("Failed to send notification email", error);
    throw new Error("Failed to send notification email");
  }
};
