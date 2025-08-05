const jwt = require('jsonwebtoken');
const config = require('../config/config');
const ErrorResponse = require('./errorResponse');

/**
 * Generate JWT token
 * @param {string|object} payload - User ID or payload object
 * @param {string} expiresIn - Token expiration time
 * @returns {string} JWT token
 */
const generateToken = (payload, expiresIn = config.jwt.expiresIn) => {
  if (typeof payload === 'string') {
    payload = { id: payload };
  }
  
  return jwt.sign(payload, config.jwt.secret, {
    expiresIn,
    issuer: 'ecommerce-api',
    audience: ['web', 'mobile']
  });
};

/**
 * Generate refresh token
 * @param {string} userId - User ID
 * @returns {string} Refresh token
 */
const generateRefreshToken = (userId) => {
  return jwt.sign(
    { id: userId },
    config.jwt.refreshSecret,
    { expiresIn: config.jwt.refreshExpire }
  );
};

/**
 * Verify JWT token
 * @param {string} token - JWT token to verify
 * @param {boolean} isRefresh - Whether this is a refresh token
 * @returns {object} Decoded token payload
 * @throws {ErrorResponse} If token is invalid or expired
 */
const verifyToken = (token, isRefresh = false) => {
  try {
    const secret = isRefresh ? config.jwt.refreshSecret : config.jwt.secret;
    return jwt.verify(token, secret, {
      issuer: 'ecommerce-api',
      audience: ['web', 'mobile']
    });
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new ErrorResponse('Token has expired', 401);
    }
    throw new ErrorResponse('Not authorized to access this route', 401);
  }
};

/**
 * Generate password reset token
 * @returns {string} Random token string
 */
const generatePasswordResetToken = () => {
  return crypto.randomBytes(20).toString('hex');
};

/**
 * Generate email verification token
 * @returns {string} Random token string
 */
const generateEmailVerificationToken = () => {
  return crypto.randomBytes(20).toString('hex');
};

/**
 * Generate random string for 2FA backup codes
 * @param {number} length - Length of the code
 * @param {string} charset - Character set to use
 * @returns {string} Random string
 */
const generateRandomString = (length = 8, charset = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') => {
  let result = '';
  const charsetLength = charset.length;
  for (let i = 0; i < length; i++) {
    result += charset.charAt(Math.floor(Math.random() * charsetLength));
  }
  return result;
};

/**
 * Generate 2FA backup codes
 * @param {number} count - Number of codes to generate
 * @param {number} length - Length of each code
 * @returns {Array} Array of backup codes
 */
const generateBackupCodes = (count = 10, length = 8) => {
  return Array(count).fill().map(() => ({
    code: generateRandomString(length),
    used: false
  }));
};

module.exports = {
  generateToken,
  generateRefreshToken,
  verifyToken,
  generatePasswordResetToken,
  generateEmailVerificationToken,
  generateBackupCodes
};
