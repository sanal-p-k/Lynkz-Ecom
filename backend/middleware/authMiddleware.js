const jwt = require('jsonwebtoken');
const { rateLimit } = require('express-rate-limit');
const { body, validationResult } = require('express-validator');
const ErrorResponse = require('../utils/errorResponse');
const User = require('../models/User');
const redisClient = require('../utils/redis');
const rateLimitConfig = require('../config/rateLimit');

/**
 * Rate limiter for authentication routes
 */
const authLimiter = rateLimit({
  windowMs: rateLimitConfig.auth.windowMs,
  max: rateLimitConfig.auth.maxAttempts,
  message: rateLimitConfig.auth.message,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: rateLimitConfig.auth.keyGenerator,
  handler: (req, res) => {
    res.status(429).json({
      success: false,
      error: rateLimitConfig.auth.message,
      errorCode: 'RATE_LIMIT_EXCEEDED'
    });
  }
});

/**
 * Protect routes with JWT authentication
 */
const protect = async (req, res, next) => {
  let token;

  // Check for token in Authorization header
  if (req.headers.authorization?.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  } 
  // Check for token in cookies
  else if (req.cookies?.token) {
    token = req.cookies.token;
  }

  // Check if token exists
  if (!token) {
    return next(
      new ErrorResponse(
        'Not authorized to access this route. No token provided.',
        401,
        'UNAUTHORIZED'
      )
    );
  }

  try {
    // Check Redis blacklist for token
    const isBlacklisted = await redisClient.get(`blacklist:${token}`);
    if (isBlacklisted) {
      return next(
        new ErrorResponse('Session expired. Please log in again.', 401, 'TOKEN_EXPIRED')
      );
    }

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    
    // Check if user still exists
    const currentUser = await User.findById(decoded.id).select('+loginAttempts +accountLockedUntil');
    
    if (!currentUser) {
      return next(
        new ErrorResponse('The user belonging to this token no longer exists', 401, 'USER_NOT_FOUND')
      );
    }

    // Check if account is locked
    if (currentUser.isAccountLocked()) {
      const remainingTime = Math.ceil((currentUser.accountLockedUntil - Date.now()) / (60 * 1000));
      return next(
        new ErrorResponse(
          `Account is locked. Please try again in ${remainingTime} minutes.`,
          403,
          'ACCOUNT_LOCKED',
          { remainingTime }
        )
      );
    }

    // Check if user changed password after the token was issued
    if (currentUser.changedPasswordAfter(decoded.iat)) {
      return next(
        new ErrorResponse('User recently changed password! Please log in again', 401, 'PASSWORD_CHANGED')
      );
    }

    // Check if email is verified (if required)
    if (process.env.REQUIRE_EMAIL_VERIFICATION === 'true' && !currentUser.isEmailVerified) {
      return next(
        new ErrorResponse('Please verify your email address to continue', 403, 'EMAIL_NOT_VERIFIED')
      );
    }

    // Grant access to protected route
    req.user = currentUser;
    res.locals.user = currentUser;
    
    // Update user's last activity
    currentUser.lastActivity = Date.now();
    await currentUser.save({ validateBeforeSave: false });
    
    next();
  } catch (err) {
    let errorMessage = 'Not authorized to access this route';
    let statusCode = 401;
    let errorCode = 'AUTH_ERROR';
    
    if (err.name === 'TokenExpiredError') {
      errorMessage = 'Your session has expired. Please log in again.';
      errorCode = 'TOKEN_EXPIRED';
    } else if (err.name === 'JsonWebTokenError') {
      errorMessage = 'Invalid token. Please log in again.';
      errorCode = 'INVALID_TOKEN';
    } else if (err.name === 'NotBeforeError') {
      errorMessage = 'Token not active yet. Please check your system clock.';
      errorCode = 'TOKEN_NOT_ACTIVE';
    }
    
    return next(new ErrorResponse(errorMessage, statusCode, errorCode));
  }
};

/**
 * Authorize user roles
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(
        new ErrorResponse(
          'User not authenticated',
          401,
          'UNAUTHENTICATED'
        )
      );
    }

    if (!roles.includes(req.user.role)) {
      return next(
        new ErrorResponse(
          `User role ${req.user.role} is not authorized to access this route`,
          403,
          'UNAUTHORIZED_ROLE',
          { 
            requiredRoles: roles,
            userRole: req.user.role 
          }
        )
      );
    }
    next();
  };
};

/**
 * Check user permissions
 */
const checkPermission = (...permissions) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(
        new ErrorResponse(
          'User not authenticated',
          401,
          'UNAUTHENTICATED'
        )
      );
    }

    // Admins have all permissions
    if (req.user.role === 'admin') {
      return next();
    }

    if (!req.user.permissions || !Array.isArray(req.user.permissions)) {
      return next(
        new ErrorResponse(
          'Insufficient permissions',
          403,
          'INSUFFICIENT_PERMISSIONS',
          { requiredPermissions: permissions }
        )
      );
    }

    // Check if user has any of the required permissions
    const hasPermission = permissions.some(permission => 
      req.user.permissions.includes(permission)
    );

    if (!hasPermission) {
      return next(
        new ErrorResponse(
          `Insufficient permissions. Required: ${permissions.join(' or ')}`,
          403,
          'INSUFFICIENT_PERMISSIONS',
          { 
            requiredPermissions: permissions,
            userPermissions: req.user.permissions 
          }
        )
      );
    }
    
    next();
  };
};

/**
 * Check if user is logged in (for view rendering)
 */
const isLoggedIn = async (req, res, next) => {
  if (req.cookies?.token) {
    try {
      // Verify token
      const decoded = jwt.verify(req.cookies.token, process.env.JWT_SECRET);
      
      // Check if user still exists
      const currentUser = await User.findById(decoded.id).select('+loginAttempts +accountLockedUntil');
      
      if (!currentUser) {
        res.clearCookie('token');
        res.clearCookie('refreshToken');
        return next();
      }

      // Check if account is locked
      if (currentUser.isAccountLocked()) {
        res.clearCookie('token');
        res.clearCookie('refreshToken');
        return next();
      }

      // Check if user changed password after the token was issued
      if (currentUser.changedPasswordAfter(decoded.iat)) {
        res.clearCookie('token');
        res.clearCookie('refreshToken');
        return next();
      }

      res.locals.user = currentUser;
      
      // Update user's last activity
      currentUser.lastActivity = Date.now();
      await currentUser.save({ validateBeforeSave: false });
      
      return next();
    } catch (err) {
      // Clear invalid token
      res.clearCookie('token');
      res.clearCookie('refreshToken');
      return next();
    }
  }
  next();
};

/**
 * Validate login request
 */
const validateLogin = [
  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email')
    .normalizeEmail(),
  
  body('password')
    .notEmpty()
    .withMessage('Please provide a password')
    .isLength({ min: 8 })
    .withMessage('Password must be at least 8 characters long'),
  
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: errors.array().map(err => err.msg).join('. '),
        errorCode: 'VALIDATION_ERROR',
        details: errors.array()
      });
    }
    next();
  }
];

/**
 * Validate registration request
 */
const validateRegister = [
  body('name')
    .trim()
    .notEmpty()
    .withMessage('Please provide a name')
    .isLength({ max: 50 })
    .withMessage('Name cannot be longer than 50 characters'),
  
  body('email')
    .trim()
    .isEmail()
    .withMessage('Please provide a valid email')
    .normalizeEmail(),
  
  body('password')
    .isStrongPassword({
      minLength: 8,
      minLowercase: 1,
      minUppercase: 1,
      minNumbers: 1,
      minSymbols: 1
    })
    .withMessage(
      'Password must be at least 8 characters long and contain at least one ' +
      'uppercase letter, one lowercase letter, one number, and one special character'
    ),
  
  body('confirmPassword')
    .custom((value, { req }) => value === req.body.password)
    .withMessage('Passwords do not match'),
  
  (req, res, next) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        error: errors.array().map(err => err.msg).join('. '),
        errorCode: 'VALIDATION_ERROR',
        details: errors.array()
      });
    }
    next();
  }
];

/**
 * Middleware to check if 2FA is required
 */
const require2FA = (req, res, next) => {
  if (req.user.twoFactorAuth && req.user.twoFactorAuth.enabled) {
    if (!req.session.twoFactorVerified) {
      return res.status(403).json({
        success: false,
        error: 'Two-factor authentication required',
        errorCode: '2FA_REQUIRED',
        requires2FA: true
      });
    }
    // Reset 2FA verification after successful check
    req.session.twoFactorVerified = false;
  }
  next();
};

/**
 * Middleware to check CSRF token
 */
const csrfProtection = (req, res, next) => {
  // Skip CSRF check for non-modifying methods
  if (['GET', 'HEAD', 'OPTIONS', 'TRACE'].includes(req.method)) {
    return next();
  }

  const csrfToken = req.headers['x-csrf-token'] || req.body._csrf;
  
  if (!csrfToken || csrfToken !== req.csrfToken()) {
    return next(
      new ErrorResponse(
        'Invalid CSRF token',
        403,
        'INVALID_CSRF_TOKEN'
      )
    );
  }
  
  next();
};

module.exports = {
  authLimiter,
  protect,
  authorize,
  checkPermission,
  isLoggedIn,
  validateLogin,
  validateRegister,
  require2FA,
  csrfProtection
};
