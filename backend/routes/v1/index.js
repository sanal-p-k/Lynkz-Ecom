const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../../middleware/authMiddleware');
const { publicLimiter, authLimiter } = require('../../middleware/security/rateLimiter');

// Import route files
const productRoutes = require('./products');
const userRoutes = require('./users');
const orderRoutes = require('./orders');
const authRoutes = require('./auth');
const paymentRoutes = require('./payments');
const settingsRoutes = require('./settings');

// Apply rate limiting to auth routes
router.use('/auth', authLimiter, authRoutes);

// Apply public rate limiting to all routes
router.use(publicLimiter);

// Public routes
router.get('/status', (req, res) => {
  res.status(200).json({
    status: 'ok',
    version: '1.0',
    timestamp: new Date().toISOString()
  });
});

// Protected routes
router.use(protect);

// Version 1 API routes
router.use('/products', productRoutes);
router.use('/users', userRoutes);
router.use('/orders', orderRoutes);
router.use('/payments', paymentRoutes);
router.use('/settings', settingsRoutes);

// Admin routes
router.use('/admin', authorize('admin'), require('./admin'));

module.exports = router;
