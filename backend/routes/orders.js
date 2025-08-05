const express = require('express');
const router = express.Router();
const {
  createOrder,
  getOrderById,
  updateOrderToPaid,
  updateOrderToDelivered,
  getMyOrders,
  getOrders,
  updateOrderStatus,
  getOrderStats,
  getSalesByProduct
} = require('../controllers/orders');

const { protect, authorize } = require('../middleware/authMiddleware');

// Public routes (if any)

// Protected routes (user must be logged in)
router.use(protect);

router
  .route('/')
  .post(createOrder)
  .get(authorize('admin'), getOrders);

router.route('/myorders').get(getMyOrders);

router
  .route('/:id')
  .get(getOrderById);

router
  .route('/:id/pay')
  .put(updateOrderToPaid);

// Admin routes
router.use(authorize('admin'));

router
  .route('/:id/deliver')
  .put(updateOrderToDelivered);

router
  .route('/:id/status')
  .put(updateOrderStatus);

router
  .route('/stats')
  .get(getOrderStats);

router
  .route('/sales-by-product')
  .get(getSalesByProduct);

module.exports = router;
