/**
 * Rate limiting configuration for different types of routes
 */

module.exports = {
  // Authentication routes (login, register, password reset)
  auth: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxAttempts: 10,
    message: 'Too many login attempts, please try again later',
    keyGenerator: (req) => req.ip
  },
  
  // Public API endpoints
  publicApi: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxAttempts: 100,
    message: 'Too many requests, please try again later',
    keyGenerator: (req) => req.ip
  },
  
  // Private API endpoints (authenticated users)
  privateApi: {
    windowMs: 15 * 60 * 1000, // 15 minutes
    maxAttempts: 200,
    message: 'Too many requests, please try again later',
    keyGenerator: (req) => req.user ? req.user.id : req.ip
  },
  
  // File uploads
  fileUpload: {
    windowMs: 60 * 60 * 1000, // 1 hour
    maxAttempts: 10,
    message: 'Too many file uploads, please try again later',
    keyGenerator: (req) => req.user ? req.user.id : req.ip
  },
  
  // Password reset requests
  passwordReset: {
    windowMs: 60 * 60 * 1000, // 1 hour
    maxAttempts: 5,
    message: 'Too many password reset attempts, please try again later',
    keyGenerator: (req) => req.body.email || req.ip
  },
  
  // Email verification requests
  emailVerification: {
    windowMs: 24 * 60 * 60 * 1000, // 24 hours
    maxAttempts: 5,
    message: 'Too many verification attempts, please try again later',
    keyGenerator: (req) => req.body.email || req.ip
  }
};
