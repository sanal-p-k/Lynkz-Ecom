const express = require('express');
const router = express.Router();
const {
  getProducts,
  getProduct,
  createProduct,
  updateProduct,
  deleteProduct,
  productPhotoUpload,
  getProductsByCategory,
  getTopRatedProducts,
  getFeaturedProducts,
  getFilteredProducts,
  updateProductInventory
} = require('../controllers/products');

const { protect, authorize } = require('../middleware/authMiddleware');
const advancedResults = require('../middleware/advancedResults');
const Product = require('../models/Product');

// Include other resource routers
const reviewRouter = require('./reviews');

// Re-route into other resource routers
router.use('/:productId/reviews', reviewRouter);

// Public routes
router
  .route('/')
  .get(
    advancedResults(Product, [
      { path: 'category', select: 'name' },
      { path: 'reviews', select: 'rating comment' }
    ]),
    getProducts
  )
  .post(protect, authorize('admin'), createProduct);

router.route('/top-rated').get(getTopRatedProducts);
router.route('/featured').get(getFeaturedProducts);
router.route('/filter').get(getFilteredProducts);
router.route('/category/:categoryId').get(getProductsByCategory);

router
  .route('/:id')
  .get(getProduct)
  .put(protect, authorize('admin'), updateProduct)
  .delete(protect, authorize('admin'), deleteProduct);

router
  .route('/:id/photo')
  .put(protect, authorize('admin'), productPhotoUpload);

router
  .route('/:id/inventory')
  .put(protect, authorize('admin'), updateProductInventory);

module.exports = router;
