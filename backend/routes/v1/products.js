const express = require('express');
const router = express.Router();
const {
  getProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  productPhotoUpload,
  getProductsInRadius
} = require('../../controllers/v1/products');
const { protect, authorize } = require('../../middleware/authMiddleware');
const { cacheMiddleware } = require('../../middleware/cache');
const advancedResults = require('../../middleware/advancedResults');
const Product = require('../../models/Product');

// Include other resource routers
const reviewRouter = require('./reviews');

// Re-route into other resource routers
router.use('/:productId/reviews', reviewRouter);

// Cache middleware configuration
const productCache = cacheMiddleware({
  key: 'products',
  ttl: 600, // 10 minutes
  invalidateOnMethods: ['POST', 'PUT', 'PATCH', 'DELETE']
});

// Public routes
router
  .route('/')
  .get(
    productCache,
    advancedResults(Product, {
      path: 'user',
      select: 'name email'
    }),
    getProducts
  );

router
  .route('/:id')
  .get(
    cacheMiddleware({ key: 'product::id' }),
    getProduct
  );

router
  .route('/radius/:zipcode/:distance')
  .get(
    protect,
    cacheMiddleware({ key: 'products:radius:zipcode:distance' }),
    getProductsInRadius
  );

// Protected routes (require authentication and authorization)
router.use(protect);
router.use(authorize('admin', 'publisher'));

router
  .route('/')
  .post(createProduct);

router
  .route('/:id')
  .put(updateProduct)
  .delete(deleteProduct);

router
  .route('/:id/photo')
  .put(productPhotoUpload);

module.exports = router;
