const express = require('express');
const router = express.Router();
const { authorize } = require('../../middleware/authMiddleware');
const {
  getDashboardStats,
  getUsers,
  getUser,
  createUser,
  updateUser,
  deleteUser,
  getProducts,
  getOrders,
  updateOrderStatus,
  getSalesStats,
  getPopularProducts
} = require('../../controllers/admin');

// Apply admin authorization to all routes
router.use(authorize('admin'));

// Dashboard stats
router.get('/dashboard', getDashboardStats);

// User management
router.route('/users')
  .get(getUsers)
  .post(createUser);

router.route('/users/:id')
  .get(getUser)
  .put(updateUser)
  .delete(deleteUser);

// Product management
router.get('/products', getProducts);

// Order management
router.route('/orders')
  .get(getOrders);

router.route('/orders/:id/status')
  .put(updateOrderStatus);

// Analytics
router.get('/analytics/sales', getSalesStats);
router.get('/analytics/products/popular', getPopularProducts);

module.exports = router;
