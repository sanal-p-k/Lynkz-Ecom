const rateLimit = require('express-rate-limit');

// Rate limiting for public endpoints
const publicLimiter = rateLimit({
  windowMs: process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000, // 15 minutes
  max: process.env.RATE_LIMIT_MAX_REQUESTS || 100, // Limit each IP to 100 requests per window
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many requests from this IP, please try again later.'
});

// Stricter rate limiting for authentication endpoints
const authLimiter = rateLimit({
  windowMs: process.env.RATE_LIMIT_AUTH_WINDOW_MS || 60 * 60 * 1000, // 1 hour
  max: process.env.RATE_LIMIT_AUTH_MAX_REQUESTS || 10, // Limit to 10 requests per hour
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many login attempts, please try again later.'
});

module.exports = {
  publicLimiter,
  authLimiter
};
