const express = require('express');
const router = express.Router();
const {
  getReviews,
  getReview,
  addReview,
  updateReview,
  deleteReview,
  getUserReviews,
  getMyReviews
} = require('../controllers/reviews');

const { protect, authorize } = require('../middleware/authMiddleware');
const advancedResults = require('../middleware/advancedResults');
const Review = require('../models/Review');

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
  .route('/me')
  .get(getMyReviews);

router
  .route('/user/:userId')
  .get(getUserReviews);

router
  .route('/:id')
  .get(getReview)
  .put(updateReview)
  .delete(deleteReview);

// Admin routes
router.use(authorize('admin'));

router
  .route('/')
  .post(addReview);

module.exports = router;
