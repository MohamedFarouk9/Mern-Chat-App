// Media Upload Service (Cloudinary + Multer)
// Lazily configures Cloudinary on first use so ESM imports remain safe regardless of env timing.

import cloudinary from "cloudinary";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import multer from "multer";
import logger from "./logger.js";

let configured = false;
/** @type {import("multer").Multer | null} */
let uploadInstance = null;

/**
 * Ensures Cloudinary SDK credentials are configured before handling uploads.
 *
 * @throws {Error} When Cloudinary environment variables are missing.
 * @returns {void}
 */
function ensureCloudinaryConfigured() {
  if (configured) return;

  const { CLOUDINARY_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } =
    process.env;
  if (!CLOUDINARY_NAME || !CLOUDINARY_API_KEY || !CLOUDINARY_API_SECRET) {
    throw new Error("Cloudinary credentials are not configured");
  }

  cloudinary.v2.config({
    cloud_name: CLOUDINARY_NAME,
    api_key: CLOUDINARY_API_KEY,
    api_secret: CLOUDINARY_API_SECRET,
  });
  configured = true;
}

/**
 * Returns a cached Multer instance backed by Cloudinary storage with a 5MB file limit.
 *
 * @returns {import("multer").Multer}
 */
function getUploadMiddleware() {
  ensureCloudinaryConfigured();
  if (uploadInstance) return uploadInstance;

  const storage = new CloudinaryStorage({
    cloudinary: cloudinary.v2,
    params: {
      folder: "pulsemesh-uploads",
      allowed_formats: ["jpg", "jpeg", "png", "webp", "gif", "pdf"],
      transformation: [{ width: 1200, height: 1200, crop: "limit" }],
    },
  });

  uploadInstance = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 },
  });

  return uploadInstance;
}

/**
 * Express middleware handling single profile image upload (`profileImage` field).
 * Attaches `req.uploadedImageUrl` on success.
 *
 * @param {import("express").Request} req - Express request.
 * @param {import("express").Response} res - Express response.
 * @param {import("express").NextFunction} next - Express next callback.
 * @returns {void}
 */
export const uploadProfileImage = (req, res, next) => {
  try {
    const uploader = getUploadMiddleware();
    uploader.single("profileImage")(req, res, (err) => {
      if (err) {
        logger.error("Upload error", err);
        return res.status(400).json({ success: false, message: err.message });
      }

      if (!req.file) {
        return res
          .status(400)
          .json({ success: false, message: "No file uploaded" });
      }

      req.uploadedImageUrl = req.file.path;
      next();
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Express middleware handling single chat message attachment (`attachment` field).
 * Populates `req.uploadedFileUrl`, `req.uploadedFileName`, `req.uploadedFileSize`, and `req.uploadedFileMimeType`.
 *
 * @param {import("express").Request} req - Express request.
 * @param {import("express").Response} res - Express response.
 * @param {import("express").NextFunction} next - Express next callback.
 * @returns {void}
 */
export const uploadMessageAttachment = (req, res, next) => {
  try {
    const uploader = getUploadMiddleware();
    uploader.single("attachment")(req, res, (err) => {
      if (err) {
        logger.error("Upload error", err);
        return res.status(400).json({ success: false, message: err.message });
      }

      if (!req.file) {
        return res
          .status(400)
          .json({ success: false, message: "No file uploaded" });
      }

      req.uploadedFileUrl = req.file.path;
      req.uploadedFileName = req.file.originalname;
      req.uploadedFileSize = req.file.size;
      req.uploadedFileMimeType = req.file.mimetype;
      next();
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Deletes an uploaded asset from Cloudinary by its public ID.
 *
 * @param {string} publicId - Cloudinary public asset identifier.
 * @returns {Promise<void>}
 */
export const deleteFile = async (publicId) => {
  try {
    ensureCloudinaryConfigured();
    await cloudinary.v2.uploader.destroy(publicId);
    logger.info("File deleted from Cloudinary", { publicId });
  } catch (error) {
    logger.error("Error deleting file", error);
    throw error;
  }
};
