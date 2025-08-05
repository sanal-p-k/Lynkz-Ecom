const speakeasy = require('speakeasy');
const QRCode = require('qrcode');
const config = require('../config/config');

/**
 * Generate 2FA secret and QR code URL
 * @param {string} email - User's email for QR code label
 * @returns {Object} Object containing secret and otpauth URL
 */
const generate2FASecret = (email) => {
  const secret = speakeasy.generateSecret({
    name: `Ecommerce App (${email})`,
    issuer: config.appName || 'Ecommerce App',
    length: 20
  });

  return {
    secret: secret.base32,
    otpauthUrl: secret.otpauth_url
  };
};

/**
 * Verify 2FA token
 * @param {string} secret - User's 2FA secret
 * @param {string} token - Token to verify
 * @returns {boolean} True if token is valid
 */
const verify2FACode = (secret, token) => {
  return speakeasy.totp.verify({
    secret,
    encoding: 'base32',
    token,
    window: 1 // 1 step (30 seconds) before/after current time
  });
};

/**
 * Generate QR code data URL for 2FA setup
 * @param {string} otpauthUrl - OTP Auth URL from generate2FASecret
 * @returns {Promise<string>} Data URL of the QR code
 */
const generateQRCode = async (otpauthUrl) => {
  try {
    return await QRCode.toDataURL(otpauthUrl);
  } catch (err) {
    console.error('Error generating QR code:', err);
    throw new Error('Failed to generate QR code');
  }
};

/**
 * Generate recovery codes for 2FA
 * @param {number} count - Number of recovery codes to generate
 * @param {number} length - Length of each code
 * @returns {Array} Array of recovery codes
 */
const generateRecoveryCodes = (count = 10, length = 12) => {
  const codes = [];
  const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  
  for (let i = 0; i < count; i++) {
    let code = '';
    for (let j = 0; j < length; j++) {
      const randomIndex = Math.floor(Math.random() * chars.length);
      code += chars[randomIndex];
    }
    // Format code in groups of 4 characters for better readability
    code = code.match(/.{1,4}/g).join('-');
    codes.push({
      code,
      used: false
    });
  }
  
  return codes;
};

/**
 * Verify a recovery code
 * @param {string} code - Code to verify
 * @param {Array} recoveryCodes - User's recovery codes
 * @returns {Object} Object with success status and updated recovery codes
 */
const verifyRecoveryCode = (code, recoveryCodes) => {
  if (!recoveryCodes || !Array.isArray(recoveryCodes)) {
    return { success: false, recoveryCodes };
  }

  const codeIndex = recoveryCodes.findIndex(
    rc => !rc.used && rc.code === code
  );

  if (codeIndex === -1) {
    return { success: false, recoveryCodes };
  }

  // Mark code as used
  const updatedCodes = [...recoveryCodes];
  updatedCodes[codeIndex] = { ...updatedCodes[codeIndex], used: true };

  return {
    success: true,
    recoveryCodes: updatedCodes
  };
};

module.exports = {
  generate2FASecret,
  verify2FACode,
  generateQRCode,
  generateRecoveryCodes,
  verifyRecoveryCode
};
