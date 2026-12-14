// Validates that all required environment variables exist
// Fails fast if core variables are missing

const validateEnv = () => {
  const requiredEnvVars = [
    "MONGO_URI",
    "JWT_SECRET",
    "FRONTEND_URL",
  ];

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

  if (missingVars.length > 0) {
    throw new Error(
      `Missing required environment variables:\n${missingVars.join("\n")}\n\nPlease check your .env file.`
    );
  }

  const optionalWarnings = [];
  if (!process.env.GOOGLE_CLIENT_ID) {
    optionalWarnings.push("GOOGLE_CLIENT_ID (Google OAuth will reject logins)");
  }
  if (!process.env.CLOUDINARY_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    optionalWarnings.push("CLOUDINARY_* (file/image uploads will fail)");
  }

  if (optionalWarnings.length > 0) {
    console.warn(`Optional integrations not configured: ${optionalWarnings.join(", ")}`);
  }

  console.log("✅ Core environment variables validated successfully");
};

export default validateEnv;
