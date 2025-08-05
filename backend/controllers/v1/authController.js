const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../../models/User');
const ErrorResponse = require('../../utils/errorResponse');
const asyncHandler = require('../../middleware/async');
const sendEmail = require('../../utils/sendEmail');
const redisClient = require('../../utils/redis');
const { generate2FASecret, verify2FACode, generateRecoveryCodes } = require('../../utils/2fa');
const logger = require('../../utils/logger');

// @desc    Get current logged in user
// @route   GET /api/v1/auth/me
// @access  Private
exports.getMe = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  res.status(200).json({
    success: true,
    data: user
  });
});

// @desc    Update user details
// @route   PUT /api/v1/auth/update-details
// @access  Private
exports.updateDetails = asyncHandler(async (req, res, next) => {
  const fieldsToUpdate = {
    name: req.body.name,
    email: req.body.email
  };

  const user = await User.findByIdAndUpdate(req.user.id, fieldsToUpdate, {
    new: true,
    runValidators: true
  });

  res.status(200).json({
    success: true,
    data: user
  });
});

// @desc    Update password
// @route   PUT /api/v1/auth/update-password
// @access  Private
exports.updatePassword = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id).select('+password');

  // Check current password
  if (!(await user.matchPassword(req.body.currentPassword))) {
    return next(new ErrorResponse('Password is incorrect', 401));
  }

  user.password = req.body.newPassword;
  await user.save();

  sendTokenResponse(user, 200, res);
});

// @desc    Logout user / clear cookie
// @route   GET /api/v1/auth/logout
// @access  Private
exports.logout = asyncHandler(async (req, res, next) => {
  // Clear token from client
  res.cookie('token', 'none', {
    expires: new Date(Date.now() + 10 * 1000),
    httpOnly: true
  });

  res.status(200).json({
    success: true,
    data: {}
  });
});

// @desc    Forgot password
// @route   POST /api/v1/auth/forgot-password
// @access  Public
exports.forgotPassword = asyncHandler(async (req, res, next) => {
  const user = await User.findOne({ email: req.body.email });

  if (!user) {
    return next(new ErrorResponse('No user with that email', 404));
  }

  // Get reset token
  const resetToken = user.getResetPasswordToken();
  await user.save({ validateBeforeSave: false });

  // Create reset URL
  const resetUrl = `${req.protocol}://${req.get('host')}/api/v1/auth/reset-password/${resetToken}`;

  try {
    await sendEmail({
      email: user.email,
      subject: 'Password Reset Token',
      template: 'password-reset',
      context: {
        name: user.name,
        resetUrl,
        resetToken
      }
    });

    res.status(200).json({ success: true, data: 'Email sent' });
  } catch (err) {
    console.log(err);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;

    await user.save({ validateBeforeSave: false });

    return next(new ErrorResponse('Email could not be sent', 500));
  }
});

// @desc    Reset password
// @route   PUT /api/v1/auth/reset-password/:token
// @access  Public
exports.resetPassword = asyncHandler(async (req, res, next) => {
  // Get hashed token
  const resetPasswordToken = crypto
    .createHash('sha256')
    .update(req.params.token)
    .digest('hex');

  const user = await User.findOne({
    resetPasswordToken,
    resetPasswordExpire: { $gt: Date.now() }
  });

  if (!user) {
    return next(new ErrorResponse('Invalid token', 400));
  }

  // Set new password
  user.password = req.body.password;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpire = undefined;
  await user.save();

  sendTokenResponse(user, 200, res);
});

// @desc    Verify email
// @route   GET /api/v1/auth/verify-email/:token
// @access  Public
exports.verifyEmail = asyncHandler(async (req, res, next) => {
  const hashedToken = crypto
    .createHash('sha256')
    .update(req.params.token)
    .digest('hex');

  const user = await User.findOne({
    emailVerificationToken: hashedToken,
    emailVerificationExpire: { $gt: Date.now() }
  });

  if (!user) {
    return next(new ErrorResponse('Invalid token or token has expired', 400));
  }

  // Update user
  user.isEmailVerified = true;
  user.emailVerificationToken = undefined;
  user.emailVerificationExpire = undefined;
  await user.save();

  sendTokenResponse(user, 200, res);
});

// @desc    Resend verification email
// @route   POST /api/v1/auth/resend-verification
// @access  Public
exports.resendVerification = asyncHandler(async (req, res, next) => {
  const user = await User.findOne({ email: req.body.email });

  if (!user) {
    return next(new ErrorResponse('No user found with this email', 404));
  }

  if (user.isEmailVerified) {
    return next(new ErrorResponse('Email is already verified', 400));
  }

  // Generate email verification token
  const verificationToken = user.getEmailVerificationToken();
  await user.save({ validateBeforeSave: false });

  // Create verification URL
  const verificationUrl = `${req.protocol}://${req.get('host')}/api/v1/auth/verify-email/${verificationToken}`;

  try {
    await sendEmail({
      email: user.email,
      subject: 'Email Verification',
      template: 'email-verification',
      context: {
        name: user.name,
        verificationUrl,
        verificationToken
      }
    });

    res.status(200).json({
      success: true,
      message: 'Verification email sent'
    });
  } catch (err) {
    user.emailVerificationToken = undefined;
    user.emailVerificationExpire = undefined;
    await user.save({ validateBeforeSave: false });

    return next(new ErrorResponse('Email could not be sent', 500));
  }
});

// @desc    Deactivate account
// @route   PUT /api/v1/auth/deactivate
// @access  Private
exports.deactivateAccount = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  user.isActive = false;
  await user.save();

  res.status(200).json({
    success: true,
    data: {}
  });
});

// @desc    Enable 2FA
// @route   POST /api/v1/auth/2fa/enable
// @access  Private
exports.enable2FA = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  
  if (user.twoFactorAuth?.enabled) {
    return next(new ErrorResponse('2FA is already enabled', 400));
  }

  const { secret, otpauthUrl } = await generate2FASecret(user.email);
  
  user.twoFactorAuth = {
    secret,
    enabled: false,
    verified: false
  };
  
  await user.save();

  res.status(200).json({
    success: true,
    data: {
      otpauthUrl,
      secret,
      message: 'Scan the QR code with your authenticator app and verify the code to enable 2FA'
    }
  });
});

// @desc    Disable 2FA
// @route   POST /api/v1/auth/2fa/disable
// @access  Private
exports.disable2FA = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  
  if (!user.twoFactorAuth?.enabled) {
    return next(new ErrorResponse('2FA is not enabled', 400));
  }

  user.twoFactorAuth = undefined;
  await user.save();

  res.status(200).json({
    success: true,
    data: {},
    message: '2FA has been disabled'
  });
});

// @desc    Verify 2FA code
// @route   POST /api/v1/auth/2fa/verify
// @access  Private
exports.verify2FACode = asyncHandler(async (req, res, next) => {
  const { token } = req.body;
  const user = await User.findById(req.user.id);
  
  if (!user.twoFactorAuth?.secret) {
    return next(new ErrorResponse('2FA is not set up', 400));
  }

  const isVerified = verify2FACode(token, user.twoFactorAuth.secret);
  
  if (!isVerified) {
    return next(new ErrorResponse('Invalid token', 400));
  }

  // If 2FA was not yet enabled, enable it now
  if (!user.twoFactorAuth.enabled) {
    user.twoFactorAuth.enabled = true;
    user.twoFactorAuth.verified = true;
    await user.save();
  }

  res.status(200).json({
    success: true,
    data: {
      verified: true,
      message: user.twoFactorAuth.enabled ? '2FA code verified' : '2FA has been enabled'
    }
  });
});

// @desc    Generate backup codes for 2FA
// @route   POST /api/v1/auth/2fa/backup-codes
// @access  Private
exports.generateBackupCodes = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  
  if (!user.twoFactorAuth?.enabled) {
    return next(new ErrorResponse('2FA is not enabled', 400));
  }

  const codes = generateRecoveryCodes();
  
  // Hash the backup codes before saving
  user.twoFactorAuth.backupCodes = codes.map(code => ({
    code: crypto.createHash('sha256').update(code).digest('hex'),
    used: false
  }));
  
  await user.save();

  // Return the plaintext codes to the user (only once!)
  res.status(200).json({
    success: true,
    data: {
      codes,
      message: 'Save these backup codes in a secure place. Each code can only be used once.'
    }
  });
});

// @desc    Get active sessions
// @route   GET /api/v1/auth/sessions
// @access  Private/Admin
exports.getActiveSessions = asyncHandler(async (req, res, next) => {
  // This would typically query a session store
  // For now, we'll return a mock response
  res.status(200).json({
    success: true,
    data: []
  });
});

// @desc    Revoke session
// @route   DELETE /api/v1/auth/sessions/:sessionId
// @access  Private/Admin
exports.revokeSession = asyncHandler(async (req, res, next) => {
  // This would typically delete a session from the session store
  // For now, we'll return a success response
  res.status(200).json({
    success: true,
    data: {},
    message: 'Session revoked successfully'
  });
});

// Helper function to get token from model, create cookie and send response
const sendTokenResponse = (user, statusCode, res) => {
  // Create token
  const token = user.getSignedJwtToken();
  const refreshToken = user.getRefreshToken();

  const options = {
    expires: new Date(
      Date.now() + process.env.JWT_COOKIE_EXPIRE * 24 * 60 * 60 * 1000
    ),
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict'
  };

  // Set refresh token in cookie
  res
    .status(statusCode)
    .cookie('refreshToken', refreshToken, options)
    .json({
      success: true,
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        isEmailVerified: user.isEmailVerified,
        has2FA: !!user.twoFactorAuth?.enabled
      }
    });
};

// @desc    Register user
// @route   POST /api/v1/auth/register
// @access  Public
exports.register = asyncHandler(async (req, res, next) => {
  const { name, email, password, role } = req.body;

  // Create user
  const user = await User.create({
    name,
    email,
    password,
    role: role || 'user'
  });

  // Generate email verification token
  const verificationToken = user.getEmailVerificationToken();
  await user.save({ validateBeforeSave: false });

  // Create verification URL
  const verificationUrl = `${req.protocol}://${req.get('host')}/api/v1/auth/verify-email/${verificationToken}`;

  try {
    await sendEmail({
      email: user.email,
      subject: 'Email Verification',
      template: 'email-verification',
      context: {
        name: user.name,
        verificationUrl,
        verificationToken
      }
    });

    // Generate token
    const token = user.getSignedJwtToken();
    const refreshToken = user.getRefreshToken();

    res.status(201).json({
      success: true,
      message: 'Registration successful. Please check your email to verify your account.',
      token,
      refreshToken,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        isEmailVerified: user.isEmailVerified
      }
    });
  } catch (err) {
    logger.error(`Error sending verification email: ${err.message}`);
    user.emailVerificationToken = undefined;
    user.emailVerificationExpire = undefined;
    await user.save({ validateBeforeSave: false });

    return next(new ErrorResponse('Email could not be sent', 500));
  }
});

// @desc    Login user
// @route   POST /api/v1/auth/login
// @access  Public
exports.login = asyncHandler(async (req, res, next) => {
  const { email, password, twoFAToken } = req.body;

  // Validate email & password
  if (!email || !password) {
    return next(new ErrorResponse('Please provide an email and password', 400));
  }

  // Check for user
  const user = await User.findOne({ email }).select('+password +loginAttempts +accountLockedUntil');

  if (!user) {
    return next(new ErrorResponse('Invalid credentials', 401));
  }

  // Check if account is locked
  if (user.isAccountLocked()) {
    const remainingTime = Math.ceil((user.accountLockedUntil - Date.now()) / (60 * 1000));
    return next(
      new ErrorResponse(
        `Account is locked. Please try again in ${remainingTime} minutes.`,
        403
      )
    );
  }

  // Check if password matches
  const isMatch = await user.matchPassword(password);

  if (!isMatch) {
    // Increment login attempts
    const { locked } = await user.incrementLoginAttempts();
    
    if (locked) {
      return next(
        new ErrorResponse(
          'Too many failed login attempts. Account has been locked for 15 minutes.',
          403
        )
      );
    }

    return next(new ErrorResponse('Invalid credentials', 401));
  }

  // Check if 2FA is enabled
  if (user.twoFactorAuth?.enabled) {
    if (!twoFAToken) {
      // Return a 202 status indicating 2FA is required
      return res.status(202).json({
        success: true,
        requires2FA: true,
        message: 'Two-factor authentication required',
        tempToken: user.getSignedJwtToken('5m')
      });
    }

    // Verify 2FA token
    const isTokenValid = verify2FACode(user.twoFactorAuth.secret, twoFAToken);
    
    if (!isTokenValid) {
      // Check backup codes if primary token fails
      const backupCodeIndex = user.twoFactorAuth.backupCodes.findIndex(
        code => !code.used && code.code === twoFAToken
      );

      if (backupCodeIndex === -1) {
        return next(new ErrorResponse('Invalid two-factor authentication code', 401));
      }

      // Mark backup code as used
      user.twoFactorAuth.backupCodes[backupCodeIndex].used = true;
      await user.save();
    }
  }

  // Reset login attempts on successful login
  await user.resetLoginAttempts();
  
  // Update last login timestamp
  user.lastLogin = Date.now();
  await user.save({ validateBeforeSave: false });

  // Generate token
  const token = user.getSignedJwtToken();
  const refreshToken = user.getRefreshToken();

  // Create secure cookie with token
  const cookieOptions = {
    expires: new Date(
      Date.now() + process.env.JWT_COOKIE_EXPIRE * 24 * 60 * 60 * 1000
    ),
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict'
  };

  // Store session in Redis
  await redisClient.set(
    `session:${user._id}:${crypto.randomBytes(16).toString('hex')}`,
    JSON.stringify({
      user: user._id,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
      lastActivity: Date.now()
    }),
    'EX',
    process.env.JWT_COOKIE_EXPIRE * 24 * 60 * 60 // 30 days
  );

  // Remove sensitive data from output
  user.password = undefined;
  user.loginAttempts = undefined;
  user.accountLockedUntil = undefined;

  res
    .status(200)
    .cookie('token', token, cookieOptions)
    .cookie('refreshToken', refreshToken, cookieOptions)
    .json({
      success: true,
      token,
      refreshToken,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        isEmailVerified: user.isEmailVerified,
        has2FA: !!user.twoFactorAuth?.enabled
      }
    });
});
