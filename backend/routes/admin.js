const express = require('express');
const router = express.Router();
const {
  getDashboardStats,
  getUsers,
  getOrders,
  getProducts,
  getReviews,
  updateReviewStatus,
  getSalesAnalytics
} = require('../controllers/admin');

const { protect, authorize } = require('../middleware/authMiddleware');

// All routes are protected and require admin role
router.use(protect);
router.use(authorize('admin'));

// Dashboard routes
router.get('/dashboard-stats', getDashboardStats);

// User management
router.get('/users', getUsers);

// Order management
router.get('/orders', getOrders);

// Product management
router.get('/products', getProducts);

// Review management
router.get('/reviews', getReviews);
router.put('/reviews/:id/status', updateReviewStatus);

// Analytics
router.get('/analytics/sales', getSalesAnalytics);

module.exports = router;
