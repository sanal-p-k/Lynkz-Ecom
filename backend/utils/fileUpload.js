const path = require('path');
const fs = require('fs');
const ErrorResponse = require('./errorResponse');
const asyncHandler = require('../middleware/async');

// Maximum file size (5MB)
const MAX_FILE_SIZE = 5 * 1024 * 1024;

// Allowed file types
const ALLOWED_FILE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
};

/**
 * Upload a file
 * @param {Object} file - The file object from multer
 * @param {string} folder - The folder to upload to (e.g., 'users', 'products')
 * @param {string} fileName - Optional custom file name (without extension)
 * @returns {Promise<string>} The file path
 */
exports.uploadFile = async (file, folder, fileName = null) => {
  // Check if file exists
  if (!file) {
    throw new ErrorResponse('Please upload a file', 400);
  }

  // Check file size
  if (file.size > MAX_FILE_SIZE) {
    throw new ErrorResponse(
      `Please upload an image less than ${MAX_FILE_SIZE / 1024 / 1024}MB`,
      400
    );
  }

  // Check file type
  if (!ALLOWED_FILE_TYPES[file.mimetype]) {
    throw new ErrorResponse(
      `Please upload an image file (${Object.values(ALLOWED_FILE_TYPES).join(', ')})`,
      400
    );
  }

  try {
    // Create custom filename
    const fileExt = ALLOWED_FILE_TYPES[file.mimetype];
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    const uploadFileName = fileName
      ? `${fileName}-${uniqueSuffix}.${fileExt}`
      : `file-${uniqueSuffix}.${fileExt}`;

    // Create uploads folder if it doesn't exist
    const uploadPath = path.join(__dirname, `../../public/uploads/${folder}`);
    if (!fs.existsSync(uploadPath)) {
      fs.mkdirSync(uploadPath, { recursive: true });
    }

    // Move file to uploads folder
    const filePath = path.join(uploadPath, uploadFileName);
    await fs.promises.rename(file.path, filePath);

    // Return file path relative to public folder
    return `/uploads/${folder}/${uploadFileName}`;
  } catch (err) {
    console.error('File upload error:', err);
    throw new ErrorResponse('Problem with file upload', 500);
  }
};

/**
 * Delete a file
 * @param {string} filePath - The file path to delete
 */
exports.deleteFile = (filePath) => {
  if (!filePath) return;

  const fullPath = path.join(__dirname, `../../public${filePath}`);
  
  if (fs.existsSync(fullPath)) {
    fs.unlink(fullPath, (err) => {
      if (err) {
        console.error('Error deleting file:', err);
      }
    });
  }
};

/**
 * Middleware to handle file uploads with multer
 * @param {string} fieldName - The name of the file field
 * @param {string} folder - The folder to upload to (e.g., 'users', 'products')
 * @returns {Function} Express middleware function
 */
exports.uploadFileMiddleware = (fieldName, folder) => {
  const multer = require('multer');
  const storage = multer.diskStorage({
    destination: (req, file, cb) => {
      const uploadPath = path.join(__dirname, `../../public/uploads/${folder}`);
      
      // Create directory if it doesn't exist
      if (!fs.existsSync(uploadPath)) {
        fs.mkdirSync(uploadPath, { recursive: true });
      }
      
      cb(null, uploadPath);
    },
    filename: (req, file, cb) => {
      const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      const fileExt = ALLOWED_FILE_TYPES[file.mimetype] || '';
      cb(null, `file-${uniqueSuffix}.${fileExt}`);
    },
  });

  // File filter
  const fileFilter = (req, file, cb) => {
    if (ALLOWED_FILE_TYPES[file.mimetype]) {
      cb(null, true);
    } else {
      cb(
        new ErrorResponse(
          `Invalid file type. Allowed types: ${Object.values(ALLOWED_FILE_TYPES).join(', ')}`,
          400
        ),
        false
      );
    }
  };

  const upload = multer({
    storage,
    fileFilter,
    limits: { fileSize: MAX_FILE_SIZE },
  }).single(fieldName);

  return (req, res, next) => {
    upload(req, res, (err) => {
      if (err) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new ErrorResponse(
              `File too large. Max size: ${MAX_FILE_SIZE / 1024 / 1024}MB`,
              400
            )
          );
        } else if (err.code === 'LIMIT_UNEXPECTED_FILE') {
          return next(
            new ErrorResponse(
              `Too many files uploaded. Maximum 1 file is allowed.`,
              400
            )
          );
        }
        return next(err);
      }
      next();
    });
  };
};
