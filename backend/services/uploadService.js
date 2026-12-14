import cloudinary from "cloudinary";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import multer from "multer";
import logger from "../utils/logger.js";

let configured = false;
let uploadInstance = null;

function ensureCloudinaryConfigured() {
  if (configured) return;

  const { CLOUDINARY_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET } = process.env;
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

function getUploadMiddleware() {
  ensureCloudinaryConfigured();
  if (uploadInstance) return uploadInstance;

  const storage = new CloudinaryStorage({
    cloudinary: cloudinary.v2,
    params: {
      folder: "chat-app-uploads",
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

/* --------------------------------------------------------------------------
   upload profile image
   -------------------------------------------------------------------------- */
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

/* --------------------------------------------------------------------------
   upload message attachments (images, files)
   -------------------------------------------------------------------------- */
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

/* --------------------------------------------------------------------------
   delete file from Cloudinary
   -------------------------------------------------------------------------- */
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
