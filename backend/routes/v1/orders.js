const express = require('express');
const router = express.Router();
const {
  createOrder,
  getOrderById,
  updateOrderToPaid,
  updateOrderToDelivered,
  getMyOrders,
  getOrders,
  getOrderStats,
  getMonthlySales,
  getSalesByProduct,
  getTopSellingProducts,
  getSalesByCategory,
  getSalesByDateRange
} = require('../../controllers/v1/orders');
const { protect, authorize } = require('../../middleware/authMiddleware');
const { cacheMiddleware } = require('../../middleware/cache');

// Cache middleware configurations
const orderCache = cacheMiddleware({
  key: 'orders',
  ttl: 300, // 5 minutes
  invalidateOnMethods: ['POST', 'PUT', 'PATCH', 'DELETE']
});

// Public routes - none

// Protected routes (require authentication)
router.use(protect);

router
  .route('/')
  .post(createOrder)
  .get(
    authorize('admin'),
    orderCache,
    getOrders
  );

router.get('/myorders', getMyOrders);

router
  .route('/:id')
  .get(
    cacheMiddleware({ key: 'order::id' }),
    getOrderById
  );

router
  .route('/:id/pay')
  .put(updateOrderToPaid);

// Admin routes
router.use(authorize('admin'));

router
  .route('/:id/deliver')
  .put(updateOrderToDelivered);

// Analytics routes with caching
router.get('/stats/overview', 
  cacheMiddleware({ key: 'orders:stats:overview', ttl: 3600 }), // 1 hour
  getOrderStats
);

router.get('/stats/monthly-sales', 
  cacheMiddleware({ key: 'orders:stats:monthly-sales', ttl: 86400 }), // 24 hours
  getMonthlySales
);

router.get('/stats/sales-by-product', 
  cacheMiddleware({ key: 'orders:stats:sales-by-product', ttl: 86400 }), // 24 hours
  getSalesByProduct
);

router.get('/stats/top-selling', 
  cacheMiddleware({ key: 'orders:stats:top-selling', ttl: 86400 }), // 24 hours
  getTopSellingProducts
);

router.get('/stats/sales-by-category', 
  cacheMiddleware({ key: 'orders:stats:sales-by-category', ttl: 86400 }), // 24 hours
  getSalesByCategory
);

router.get('/stats/sales-by-date', 
  cacheMiddleware({ 
    key: (req) => `orders:stats:sales-by-date:${req.query.startDate}-${req.query.endDate}`,
    ttl: 86400 // 24 hours
  }),
  getSalesByDateRange
);

module.exports = router;
