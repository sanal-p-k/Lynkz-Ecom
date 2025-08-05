const jwt = require('jsonwebtoken');
const User = require('../../models/User');
const ErrorResponse = require('../../utils/errorResponse');
const asyncHandler = require('../../middleware/async');
const { generate2FASecret, verify2FACode, generateRecoveryCodes } = require('../../utils/2fa');
const redisClient = require('../../utils/redis');
const logger = require('../../utils/logger');

// @desc    Enable 2FA for user account
// @route   POST /api/v1/auth/2fa/enable
// @access  Private
exports.enable2FA = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  
  if (user.twoFactorAuth?.enabled) {
    return next(new ErrorResponse('2FA is already enabled', 400));
  }

  // Generate a new 2FA secret
  const secret = generate2FASecret();
  
  // Generate backup codes
  const backupCodes = generateRecoveryCodes(5);
  
  // Store the secret and backup codes (temporarily)
  user.twoFactorAuth = {
    enabled: false, // Will be enabled after verification
    secret: secret.base32,
    tempSecret: secret.base32,
    tempSecretExpire: Date.now() + 10 * 60 * 1000, // 10 minutes to verify
    backupCodes: backupCodes.map(code => ({
      code,
      used: false
    }))
  };
  
  await user.save();

  res.status(200).json({
    success: true,
    data: {
      secret: secret.base32,
      otpauthUrl: secret.otpauth_url,
      backupCodes
    },
    message: 'Scan the QR code with your authenticator app and verify the code to enable 2FA'
  });
});

// @desc    Verify 2FA setup
// @route   POST /api/v1/auth/2fa/verify
// @access  Private
exports.verify2FACode = asyncHandler(async (req, res, next) => {
  const { token } = req.body;
  const user = await User.findById(req.user.id);

  if (!token) {
    return next(new ErrorResponse('Please provide the 2FA token', 400));
  }

  if (!user.twoFactorAuth?.tempSecret) {
    return next(new ErrorResponse('No 2FA setup in progress', 400));
  }

  if (Date.now() > user.twoFactorAuth.tempSecretExpire) {
    // Clear the temporary secret if expired
    user.twoFactorAuth.tempSecret = undefined;
    user.twoFactorAuth.tempSecretExpire = undefined;
    await user.save();
    
    return next(new ErrorResponse('2FA setup session expired. Please try again.', 400));
  }

  // Verify the token
  const isVerified = verify2FACode(user.twoFactorAuth.tempSecret, token);
  
  if (!isVerified) {
    return next(new ErrorResponse('Invalid 2FA token', 400));
  }

  // Enable 2FA
  user.twoFactorAuth = {
    enabled: true,
    secret: user.twoFactorAuth.tempSecret,
    backupCodes: user.twoFactorAuth.backupCodes
  };
  
  await user.save();

  res.status(200).json({
    success: true,
    message: '2FA has been enabled successfully',
    backupCodes: user.twoFactorAuth.backupCodes.filter(code => !code.used).map(code => code.code)
  });
});

// @desc    Disable 2FA for user account
// @route   POST /api/v1/auth/2fa/disable
// @access  Private
exports.disable2FA = asyncHandler(async (req, res, next) => {
  const { password } = req.body;
  const user = await User.findById(req.user.id).select('+password');

  if (!user.twoFactorAuth?.enabled) {
    return next(new ErrorResponse('2FA is not enabled', 400));
  }

  // Verify password
  if (!(await user.matchPassword(password))) {
    return next(new ErrorResponse('Incorrect password', 401));
  }

  // Disable 2FA
  user.twoFactorAuth = undefined;
  await user.save();

  res.status(200).json({
    success: true,
    message: '2FA has been disabled successfully'
  });
});

// @desc    Generate new 2FA backup codes
// @route   POST /api/v1/auth/2fa/backup-codes
// @access  Private
exports.generateBackupCodes = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);

  if (!user.twoFactorAuth?.enabled) {
    return next(new ErrorResponse('2FA is not enabled', 400));
  }

  // Generate new backup codes
  const backupCodes = generateRecoveryCodes(5);
  
  // Update user with new backup codes
  user.twoFactorAuth.backupCodes = backupCodes.map(code => ({
    code,
    used: false
  }));
  
  await user.save();

  res.status(200).json({
    success: true,
    data: {
      backupCodes
    },
    message: 'New backup codes generated. Please save them in a secure place.'
  });
});

// @desc    Get active sessions for the current user
// @route   GET /api/v1/auth/sessions
// @access  Private
exports.getActiveSessions = asyncHandler(async (req, res, next) => {
  const sessions = [];
  
  // Get all session keys for the user
  const keys = await redisClient.keys(`session:${req.user.id}:*`);
  
  // Get session data for each key
  for (const key of keys) {
    const sessionData = await redisClient.get(key);
    if (sessionData) {
      const session = JSON.parse(sessionData);
      sessions.push({
        id: key.split(':').pop(),
        ip: session.ip,
        userAgent: session.userAgent,
        lastActivity: new Date(session.lastActivity),
        current: req.cookies.token === session.token
      });
    }
  }

  res.status(200).json({
    success: true,
    count: sessions.length,
    data: sessions
  });
});

// @desc    Revoke a session
// @route   DELETE /api/v1/auth/sessions/:sessionId
// @access  Private
exports.revokeSession = asyncHandler(async (req, res, next) => {
  const { sessionId } = req.params;
  
  // Delete the session
  const deleted = await redisClient.del(`session:${req.user.id}:${sessionId}`);
  
  if (!deleted) {
    return next(new ErrorResponse('Session not found', 404));
  }

  // If revoking the current session, clear cookies
  if (req.cookies.token) {
    const decoded = jwt.verify(req.cookies.token, process.env.JWT_SECRET);
    
    if (decoded.sessionId === sessionId) {
      res.clearCookie('token');
      res.clearCookie('refreshToken');
    }
  }

  res.status(200).json({
    success: true,
    data: {},
    message: 'Session revoked successfully'
  });
});

// @desc    Deactivate user account
// @route   PUT /api/v1/auth/deactivate
// @access  Private
exports.deactivateAccount = asyncHandler(async (req, res, next) => {
  const { password } = req.body;
  const user = await User.findById(req.user.id).select('+password');

  // Verify password
  if (!(await user.matchPassword(password))) {
    return next(new ErrorResponse('Incorrect password', 401));
  }

  // Mark account as deactivated
  user.active = false;
  user.deactivatedAt = Date.now();
  
  // Invalidate all sessions
  await redisClient.del(`user:${user._id}:sessions`);
  
  // Clear refresh tokens
  user.refreshTokens = [];
  
  await user.save();

  // Clear cookies
  res.clearCookie('token');
  res.clearCookie('refreshToken');

  res.status(200).json({
    success: true,
    message: 'Your account has been deactivated. You can reactivate it by logging in again.'
  });
});
