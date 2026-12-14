import nodemailer from "nodemailer";
import logger from "../utils/logger.js";

let cachedTransporter = null;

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

function getSenderAddress() {
  const { EMAIL_USER, EMAIL_FROM_NAME } = process.env;
  if (EMAIL_FROM_NAME && EMAIL_USER) {
    return `"${EMAIL_FROM_NAME}" <${EMAIL_USER}>`;
  }
  return EMAIL_USER || "noreply@chatflow.local";
}

function getFrontendUrl() {
  return process.env.FRONTEND_URL || "http://localhost:3000";
}

/* --------------------------------------------------------------------------
   send verification email
   -------------------------------------------------------------------------- */
export const sendVerificationEmail = async (email, token) => {
  try {
    const verificationLink = `${getFrontendUrl()}/verify-email?token=${token}`;

    const mailOptions = {
      from: getSenderAddress(),
      to: email,
      subject: "Verify your email address",
      html: `<p>Thank you for registering! Please click the link below to verify your email address:</p>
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

/* --------------------------------------------------------------------------
   send password reset email
   -------------------------------------------------------------------------- */
export const sendResetEmail = async (email, token) => {
  try {
    const resetLink = `${getFrontendUrl()}/reset-password?token=${token}`;

    const mailOptions = {
      from: getSenderAddress(),
      to: email,
      subject: "Reset your password",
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

/* --------------------------------------------------------------------------
   send notification email (optional: batched digest)
   -------------------------------------------------------------------------- */
export const sendNotificationEmail = async (email, notifications) => {
  try {
    const mailOptions = {
      from: getSenderAddress(),
      to: email,
      subject: "You have new notifications",
      html: `
        <h2>You have a new notification</h2>
        <p>${notifications?.message || "Check your chat app for details."}</p>
      `,
    };
    await getTransporter().sendMail(mailOptions);
    logger.info("Notification email sent", { email });
  } catch (error) {
    logger.error("Failed to send notification email", error);
    throw new Error("Failed to send notification email");
  }
};
