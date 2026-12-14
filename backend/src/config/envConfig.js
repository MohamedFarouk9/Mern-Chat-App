// Validates that all required environment variables exist on boot.
// Fails fast on missing core settings while warning cleanly on optional integrations.

/**
 * Validates required and optional PulseMesh backend environment variables.
 * Enforces minimum JWT secret entropy, email mode invariants, and Redis URL format
 * prior to initializing database pools or network servers.
 *
 * @throws {Error} When any mandatory variable is missing or malformed.
 * @returns {void}
 */
const validateEnv = () => {
  const requiredEnvVars = ["MONGO_URI", "JWT_SECRET", "FRONTEND_URL"];

  const missingVars = requiredEnvVars.filter((envVar) => !process.env[envVar]);

  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters long");
  }

  const emailMode = process.env.EMAIL_MODE || "mock";
  if (!["real", "mock"].includes(emailMode)) {
    throw new Error('EMAIL_MODE must be either "real" or "mock"');
  }

  if (emailMode === "real" && (!process.env.EMAIL_USER || !process.env.EMAIL_PASSWORD)) {
    missingVars.push("EMAIL_USER", "EMAIL_PASSWORD");
  }

  if (
    process.env.REDIS_URL &&
    !/^rediss?:\/\/.+/.test(process.env.REDIS_URL.trim())
  ) {
    throw new Error('REDIS_URL must start with "redis://" or "rediss://"');
  }

  if (
    process.env.LIVEKIT_API_SECRET &&
    process.env.LIVEKIT_API_SECRET.length < 32
  ) {
    throw new Error("LIVEKIT_API_SECRET must be at least 32 characters long");
  }

  if (missingVars.length > 0) {
    throw new Error(
      `Missing required environment variables:\n${missingVars.join("\n")}\n\nPlease check your .env file.`
    );
  }

  const optionalWarnings = [];
  if (!process.env.GOOGLE_CLIENT_ID) {
    optionalWarnings.push("GOOGLE_CLIENT_ID (Google OAuth will reject logins)");
  }
  if (
    !process.env.CLOUDINARY_NAME ||
    !process.env.CLOUDINARY_API_KEY ||
    !process.env.CLOUDINARY_API_SECRET
  ) {
    optionalWarnings.push("CLOUDINARY_* (file/image uploads will fail)");
  }
  if (process.env.REDIS_DISABLED === "true") {
    optionalWarnings.push("REDIS_DISABLED=true (running in single-node memory mode)");
  } else if (!process.env.REDIS_URL) {
    console.log("ℹ️  REDIS_URL not set; defaulting to redis://127.0.0.1:6379 if available");
  }

  if (optionalWarnings.length > 0) {
    console.warn(`Optional integrations notice: ${optionalWarnings.join(", ")}`);
  }

  console.log("✅ PulseMesh core environment variables validated successfully");
};

export default validateEnv;
