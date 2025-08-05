const User = require('../../models/User');
const ErrorResponse = require('../../utils/errorResponse');
const asyncHandler = require('../../middleware/async');
const sendEmail = require('../../utils/sendEmail');
const crypto = require('crypto');
const validator = require('validator');
const redisClient = require('../../utils/redis');
const logger = require('../../utils/logger');
const { uploadFile, deleteFile } = require('../../utils/fileUpload');
const { generateToken, generateRefreshToken } = require('../../utils/tokenUtils');
const { generate2FASecret, verify2FACode } = require('../../utils/2fa');

/**
 * @desc    Register user
 * @route   POST /api/v1/auth/register
 * @access  Public
 */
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

  // Send verification email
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

    sendTokenResponse(user, 201, res, 'Registration successful. Please check your email to verify your account.');
  } catch (err) {
    logger.error(`Error sending verification email: ${err.message}`);
    user.emailVerificationToken = undefined;
    user.emailVerificationExpire = undefined;
    await user.save({ validateBeforeSave: false });

    return next(new ErrorResponse('Email could not be sent', 500));
  }
});

/**
 * @desc    Login user
 * @route   POST /api/v1/auth/login
 * @access  Public
 */
exports.login = asyncHandler(async (req, res, next) => {
  const { email, password, token: twoFAToken } = req.body;

  // Validate email & password
  if (!email || !password) {
    return next(new ErrorResponse('Please provide an email and password', 400));
  }

  // Check for user
  const user = await User.findOne({ email }).select('+password');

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
    const { locked, remaining } = await user.incrementLoginAttempts();
    
    if (locked) {
      return next(
        new ErrorResponse(
          'Too many failed login attempts. Account has been locked for 15 minutes.',
          403
        )
      );
    }

    return next(
      new ErrorResponse(
        `Invalid credentials. ${remaining} attempts remaining.`,
        401
      )
    );
  }

  // Check if 2FA is enabled
  if (user.twoFactorAuth && user.twoFactorAuth.enabled) {
    if (!twoFAToken) {
      // Return a 202 status indicating 2FA is required
      return res.status(202).json({
        success: true,
        requires2FA: true,
        message: 'Two-factor authentication required',
        tempToken: generateToken(user.id, '5m')
      });
    }

    // Verify 2FA token
    const isTokenValid = verify2FACode(user.twoFactorAuth.secret, twoFAToken);
    
    if (!isTokenValid) {
      return next(new ErrorResponse('Invalid two-factor authentication code', 401));
    }
  }

  // Reset login attempts on successful login
  await user.resetLoginAttempts();
  
  // Update last login timestamp
  user.lastLogin = Date.now();
  await user.save({ validateBeforeSave: false });

  // Send token response
  sendTokenResponse(user, 200, res, 'Login successful');
});

/**
 * @desc    Get current logged in user
 * @route   GET /api/v1/auth/me
 * @access  Private
 */
exports.getMe = asyncHandler(async (req, res, next) => {
  // req.user is set in auth middleware
  const user = await User.findById(req.user.id);
  
  res.status(200).json({
    success: true,
    data: user
  });
});

/**
 * @desc    Update user details
 * @route   PUT /api/v1/auth/updatedetails
 * @access  Private
 */
exports.updateDetails = asyncHandler(async (req, res, next) => {
  const fieldsToUpdate = {
    name: req.body.name,
    email: req.body.email,
    phone: req.body.phone
  };

  const user = await User.findByIdAndUpdate(req.user.id, fieldsToUpdate, {
    new: true,
    runValidators: true
  });

  // Clear user cache
  await redisClient.del(`user:${user._id}`);

  res.status(200).json({
    success: true,
    data: user
  });
});

/**
 * @desc    Update password
 * @route   PUT /api/v1/auth/updatepassword
 * @access  Private
 */
exports.updatePassword = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id).select('+password');

  // Check current password
  if (!(await user.matchPassword(req.body.currentPassword))) {
    return next(new ErrorResponse('Password is incorrect', 401));
  }

  user.password = req.body.newPassword;
  await user.save();

  // Clear user cache
  await redisClient.del(`user:${user._id}`);

  sendTokenResponse(user, 200, res, 'Password updated successfully');
});

/**
 * @desc    Forgot password
 * @route   POST /api/v1/auth/forgotpassword
 * @access  Public
 */
exports.forgotPassword = asyncHandler(async (req, res, next) => {
  const user = await User.findOne({ email: req.body.email });

  if (!user) {
    return next(new ErrorResponse('No user with that email', 404));
  }

  // Get reset token
  const resetToken = user.getResetPasswordToken();
  await user.save({ validateBeforeSave: false });

  // Create reset URL
  const resetUrl = `${req.protocol}://${req.get('host')}/api/v1/auth/resetpassword/${resetToken}`;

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
    logger.error(`Error sending password reset email: ${err.message}`);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;
    await user.save({ validateBeforeSave: false });

    return next(new ErrorResponse('Email could not be sent', 500));
  }
});

/**
 * @desc    Reset password
 * @route   PUT /api/v1/auth/resetpassword/:resettoken
 * @access  Public
 */
exports.resetPassword = asyncHandler(async (req, res, next) => {
  // Get hashed token
  const resetPasswordToken = crypto
    .createHash('sha256')
    .update(req.params.resettoken)
    .digest('hex');

  const user = await User.findOne({
    resetPasswordToken,
    resetPasswordExpire: { $gt: Date.now() }
  });

  if (!user) {
    return next(new ErrorResponse('Invalid token or token has expired', 400));
  }

  // Set new password
  user.password = req.body.password;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpire = undefined;
  await user.save();

  // Clear user cache
  await redisClient.del(`user:${user._id}`);

  sendTokenResponse(user, 200, res, 'Password reset successful');
});

/**
 * @desc    Verify email
 * @route   GET /api/v1/auth/verifyemail/:verificationtoken
 * @access  Public
 */
exports.verifyEmail = asyncHandler(async (req, res, next) => {
  // Get hashed token
  const emailVerificationToken = crypto
    .createHash('sha256')
    .update(req.params.verificationtoken)
    .digest('hex');

  const user = await User.findOne({
    emailVerificationToken,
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

  // Clear user cache
  await redisClient.del(`user:${user._id}`);

  res.status(200).json({
    success: true,
    message: 'Email verified successfully',
    data: {
      name: user.name,
      email: user.email
    }
  });
});

/**
 * @desc    Get all users
 * @route   GET /api/v1/users
 * @access  Private/Admin
 */
exports.getUsers = asyncHandler(async (req, res, next) => {
  res.status(200).json(res.advancedResults);
});

/**
 * @desc    Create new user (admin only)
 * @route   POST /api/v1/users
 * @access  Private/Admin
 */
exports.createUser = asyncHandler(async (req, res, next) => {
  // Create user
  const user = await User.create({
    name: req.body.name,
    email: req.body.email,
    password: req.body.password,
    role: req.body.role || 'user',
    isEmailVerified: req.body.isEmailVerified || false,
    isActive: req.body.isActive !== undefined ? req.body.isActive : true
  });

  // Clear users cache
  await redisClient.del('users');

  res.status(201).json({
    success: true,
    data: user
  });
});

/**
 * @desc    Update user (admin only)
 * @route   PUT /api/v1/users/:id
 * @access  Private/Admin
 */
exports.updateUser = asyncHandler(async (req, res, next) => {
  const fieldsToUpdate = {
    name: req.body.name,
    email: req.body.email,
    role: req.body.role,
    isEmailVerified: req.body.isEmailVerified,
    isActive: req.body.isActive
  };

  // Remove undefined fields
  Object.keys(fieldsToUpdate).forEach(key => {
    if (fieldsToUpdate[key] === undefined) {
      delete fieldsToUpdate[key];
    }
  });

  const user = await User.findByIdAndUpdate(req.params.id, fieldsToUpdate, {
    new: true,
    runValidators: true
  });

  if (!user) {
    return next(
      new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
    );
  }

  // Clear user and users cache
  await Promise.all([
    redisClient.del(`user:${user._id}`),
    redisClient.del('users')
  ]);

  res.status(200).json({
    success: true,
    data: user
  });
});

/**
 * @desc    Delete user (admin only)
 * @route   DELETE /api/v1/users/:id
 * @access  Private/Admin
 */
exports.deleteUser = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.params.id);

  if (!user) {
    return next(
      new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
    );
  }

  // Prevent deleting own account
  if (user._id.toString() === req.user.id) {
    return next(
      new ErrorResponse('You cannot delete your own account', 400)
    );
  }

  // Delete user photo if exists
  if (user.avatar && user.avatar !== 'no-photo.jpg') {
    await deleteFile(`uploads/users/${user.avatar}`);
  }

  await user.deleteOne();

  // Clear user and users cache
  await Promise.all([
    redisClient.del(`user:${user._id}`),
    redisClient.del('users')
  ]);

  res.status(200).json({
    success: true,
    data: {}
  });
});

/**
 * @desc    Get single user
 * @route   GET /api/v1/users/:id
 * @access  Private/Admin
 */
exports.getUser = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.params.id);

  if (!user) {
    return next(
      new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
    );
  }

  res.status(200).json({
    success: true,
    data: user
  });
});

/**
 * @desc    Upload user photo
 * @route   PUT /api/v1/users/photo
 * @access  Private
 */
exports.uploadPhoto = asyncHandler(async (req, res, next) => {
  if (!req.files) {
    return next(new ErrorResponse(`Please upload a file`, 400));
  }

  const file = req.files.file;

  // Check file type
  if (!file.mimetype.startsWith('image')) {
    return next(new ErrorResponse(`Please upload an image file`, 400));
  }

  // Check file size
  const maxSize = process.env.MAX_FILE_UPLOAD || 1000000;
  if (file.size > maxSize) {
    return next(
      new ErrorResponse(
        `Please upload an image less than ${maxSize / 1000000}MB`,
        400
      )
    );
  }

  // Upload file
  try {
    // Delete old photo if exists
    const user = await User.findById(req.user.id);
    if (user.avatar && user.avatar !== 'no-photo.jpg') {
      await deleteFile(`uploads/users/${user.avatar}`);
    }

    // Upload new photo
    const fileName = `user_${user._id}${path.parse(file.name).ext}`;
    await uploadFile(file, `uploads/users/${fileName}`);

    // Update user
    user.avatar = fileName;
    await user.save();

    // Clear user cache
    await redisClient.del(`user:${user._id}`);

    res.status(200).json({
      success: true,
      data: fileName
    });
  } catch (err) {
    logger.error(`Error uploading user photo: ${err.message}`);
    return next(new ErrorResponse(`Problem with file upload`, 500));
  }
});

/**
 * @desc    Enable/Disable Two-Factor Authentication
 * @route   PUT /api/v1/auth/2fa
 * @access  Private
 */
exports.toggle2FA = asyncHandler(async (req, res, next) => {
  const { enabled } = req.body;
  const user = await User.findById(req.user.id);

  if (enabled) {
    // Enable 2FA
    if (!user.twoFactorAuth || !user.twoFactorAuth.enabled) {
      const { secret, otpauthUrl } = generate2FASecret(user.email);
      
      user.twoFactorAuth = {
        enabled: true,
        secret,
        backupCodes: Array(10).fill().map(() => ({
          code: crypto.randomBytes(4).toString('hex').toUpperCase(),
          used: false
        }))
      };

      await user.save();

      // Clear user cache
      await redisClient.del(`user:${user._id}`);

      return res.status(200).json({
        success: true,
        message: 'Two-factor authentication enabled',
        data: {
          secret,
          otpauthUrl,
          backupCodes: user.twoFactorAuth.backupCodes
        }
      });
    }
  } else {
    // Disable 2FA
    if (user.twoFactorAuth && user.twoFactorAuth.enabled) {
      user.twoFactorAuth = {
        enabled: false,
        secret: undefined,
        backupCodes: []
      };

      await user.save();

      // Clear user cache
      await redisClient.del(`user:${user._id}`);

      return res.status(200).json({
        success: true,
        message: 'Two-factor authentication disabled',
        data: {}
      });
    }
  }

  res.status(400).json({
    success: false,
    message: 'Invalid request'
  });
});

/**
 * @desc    Get all users
 * @route   GET /api/v1/users
 * @access  Private/Admin
 */
exports.getUsers = asyncHandler(async (req, res, next) => {
  res.status(200).json(res.advancedResults);
});

/**
 * @desc    Get single user
 * @route   GET /api/v1/users/:id
 * @access  Private/Admin
 */
exports.getUser = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.params.id);

  if (!user) {
    return next(
      new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
    );
  }

  res.status(200).json({
    success: true,
    data: user
  });
});

/**
 * @desc    Create user
 * @route   POST /api/v1/users
 * @access  Private/Admin
 */
exports.createUser = asyncHandler(async (req, res, next) => {
  const user = await User.create(req.body);

  res.status(201).json({
    success: true,
    data: user
  });
});

/**
 * @desc    Update user
 * @route   PUT /api/v1/users/:id
 * @access  Private/Admin
 */
exports.updateUser = asyncHandler(async (req, res, next) => {
  const user = await User.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true
  });

  if (!user) {
    return next(
      new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
    );
  }

  // Clear user cache
  await redisClient.del(`user:${user._id}`);

  res.status(200).json({
    success: true,
    data: user
  });
});

/**
 * @desc    Delete user
 * @route   DELETE /api/v1/users/:id
 * @access  Private/Admin
 */
exports.deleteUser = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.params.id);

  if (!user) {
    return next(
      new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
    );
  }

  await user.remove();

  // Clear user cache
  await redisClient.del(`user:${user._id}`);

  res.status(200).json({
    success: true,
    data: {}
  });
});

// Helper function to get token from model, create cookie and send response
/**
 * @desc    Register a new user
 * @route   POST /api/v1/auth/register
 * @access  Public
 */
exports.register = asyncHandler(async (req, res, next) => {
  const { name, email, password, role } = req.body;

  // Create user
  const user = await User.create({
    name,
    email,
    password,
    role: role || 'user'
  });

  // Generate token
  const token = user.getSignedJwtToken();
  const refreshToken = user.getRefreshToken();

  res.status(201).json({
    success: true,
    token,
    refreshToken,
    data: user
  });
});

/**
 * @desc    Login user
 * @route   POST /api/v1/auth/login
 * @access  Public
 */
exports.login = asyncHandler(async (req, res, next) => {
  const { email, password } = req.body;

  // Validate email & password
  if (!email || !password) {
    return next(new ErrorResponse('Please provide an email and password', 400));
  }

  // Check for user
  const user = await User.findOne({ email }).select('+password');

  if (!user) {
    return next(new ErrorResponse('Invalid credentials', 401));
  }

  // Check if password matches
  const isMatch = await user.matchPassword(password);

  if (!isMatch) {
    return next(new ErrorResponse('Invalid credentials', 401));
  }

  // Generate token
  const token = user.getSignedJwtToken();
  const refreshToken = user.getRefreshToken();

  res.status(200).json({
    success: true,
    token,
    refreshToken,
    data: user
  });
});

/**
 * @desc    Log user out / clear cookie
 * @route   GET /api/v1/auth/logout
 * @access  Private
 */
exports.logout = asyncHandler(async (req, res, next) => {
  res.cookie('token', 'none', {
    expires: new Date(Date.now() + 10 * 1000),
    httpOnly: true
  });

  res.status(200).json({
    success: true,
    data: {}
  });
});

/**
 * @desc    Get current logged in user
 * @route   GET /api/v1/auth/me
 * @access  Private
 */
exports.getMe = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);

  res.status(200).json({
    success: true,
    data: user
  });
});

/**
 * @desc    Update user details
 * @route   PUT /api/v1/auth/updatedetails
 * @access  Private
 */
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

/**
 * @desc    Update password
 * @route   PUT /api/v1/auth/updatepassword
 * @access  Private
 */
exports.updatePassword = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id).select('+password');

  // Check current password
  if (!(await user.matchPassword(req.body.currentPassword))) {
    return next(new ErrorResponse('Password is incorrect', 401));
  }

  user.password = req.body.newPassword;
  await user.save();

  sendTokenResponse(user, 200, res, 'Password updated successfully');
});

/**
 * @desc    Forgot password
 * @route   POST /api/v1/auth/forgotpassword
 * @access  Public
 */
exports.forgotPassword = asyncHandler(async (req, res, next) => {
  const user = await User.findOne({ email: req.body.email });

  if (!user) {
    return next(new ErrorResponse('There is no user with that email', 404));
  }

  // Get reset token
  const resetToken = user.getResetPasswordToken();

  await user.save({ validateBeforeSave: false });

  // Create reset URL
  const resetUrl = `${req.protocol}://${req.get('host')}/api/v1/auth/resetpassword/${resetToken}`;

  const message = `You are receiving this email because you (or someone else) has requested the reset of a password. Please make a PUT request to: \n\n ${resetUrl}`;

  try {
    await sendEmail({
      email: user.email,
      subject: 'Password reset token',
      message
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

/**
 * @desc    Reset password
 * @route   PUT /api/v1/auth/resetpassword/:resettoken
 * @access  Public
 */
exports.resetPassword = asyncHandler(async (req, res, next) => {
  // Get hashed token
  const resetPasswordToken = crypto
    .createHash('sha256')
    .update(req.params.resettoken)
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

  sendTokenResponse(user, 200, res, 'Password reset successful');
});

/**
 * @desc    Verify email
 * @route   GET /api/v1/auth/verify-email/:token
 * @access  Public
 */
exports.verifyEmail = asyncHandler(async (req, res, next) => {
  // Get hashed token
  const emailVerificationToken = crypto
    .createHash('sha256')
    .update(req.params.token)
    .digest('hex');

  const user = await User.findOne({
    emailVerificationToken,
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

  res.status(200).json({
    success: true,
    message: 'Email verified successfully'
  });
});

/**
 * @desc    Refresh token
 * @route   GET /api/v1/auth/refresh-token
 * @access  Private
 */
exports.refreshToken = asyncHandler(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  const token = user.getSignedJwtToken();
  const refreshToken = user.getRefreshToken();

  res.status(200).json({
    success: true,
    token,
    refreshToken
  });
});

// Helper function to get token from model, create cookie and send response
const sendTokenResponse = (user, statusCode, res, message) => {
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

  // Set secure flag in production
  if (process.env.NODE_ENV === 'production') {
    options.secure = true;
  }

  // Remove sensitive data from output
  user.password = undefined;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpire = undefined;
  user.emailVerificationToken = undefined;
  user.emailVerificationExpire = undefined;

  // Cache user data
  redisClient.set(`user:${user._id}`, JSON.stringify(user), 3600); // Cache for 1 hour

  res
    .status(statusCode)
    .cookie('token', token, options)
    .cookie('refreshToken', refreshToken, options)
    .json({
      success: true,
      message,
      token,
      refreshToken,
      data: user
    });
};
