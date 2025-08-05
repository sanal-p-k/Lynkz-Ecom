const express = require('express');
const router = express.Router();
const {
  getReviews,
  getReview,
  addReview,
  updateReview,
  deleteReview,
  getProductReviews,
  getMyReviews
} = require('../../controllers/v1/reviews');

const { protect, authorize } = require('../../middleware/authMiddleware');
const advancedResults = require('../../middleware/advancedResults');
const Review = require('../../models/Review');

// Public routes
router
  .route('/')
  .get(
    advancedResults(Review, [
      { path: 'user', select: 'name avatar' },
      { path: 'product', select: 'name image' }
    ]),
    getReviews
  );

// Protected routes
router.use(protect);

router
  .route('/my-reviews')
  .get(getMyReviews);

router
  .route('/:productId')
  .get(getProductReviews)
  .post(
    authorize('user', 'admin'),
    addReview
  );

router
  .route('/:id')
  .get(getReview)
  .put(
    authorize('user', 'admin'),
    updateReview
  )
  .delete(
    authorize('user', 'admin'),
    deleteReview
  );

module.exports = router;
