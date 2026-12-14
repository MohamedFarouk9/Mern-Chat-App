// Loads environment variables from .env before any other module evaluates process.env.
// Must remain the very first import in src/server.js under ESM semantics.

import dotenv from "dotenv";

dotenv.config();
