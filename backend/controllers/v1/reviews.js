const ErrorResponse = require('../../utils/errorResponse');
const asyncHandler = require('../../middleware/async');
const Review = require('../../models/Review');
const Product = require('../../models/Product');
const { cache } = require('../../utils/cache');

// @desc    Get all reviews
// @route   GET /api/v1/reviews
// @route   GET /api/v1/products/:productId/reviews
// @access  Public
exports.getReviews = asyncHandler(async (req, res, next) => {
  if (req.params.productId) {
    const reviews = await Review.find({ product: req.params.productId })
      .populate({
        path: 'user',
        select: 'name avatar'
      })
      .populate({
        path: 'product',
        select: 'name image'
      });

    return res.status(200).json({
      success: true,
      count: reviews.length,
      data: reviews
    });
  } else {
    res.status(200).json(res.advancedResults);
  }
});

// @desc    Get single review
// @route   GET /api/v1/reviews/:id
// @access  Public
exports.getReview = asyncHandler(async (req, res, next) => {
  const review = await Review.findById(req.params.id)
    .populate({
      path: 'user',
      select: 'name avatar'
    })
    .populate({
      path: 'product',
      select: 'name image'
    });

  if (!review) {
    return next(
      new ErrorResponse(`No review found with the id of ${req.params.id}`, 404)
    );
  }

  res.status(200).json({
    success: true,
    data: review
  });
});

// @desc    Add review
// @route   POST /api/v1/products/:productId/reviews
// @access  Private
exports.addReview = asyncHandler(async (req, res, next) => {
  // Add user to req.body
  req.body.user = req.user.id;
  req.body.product = req.params.productId;

  const product = await Product.findById(req.params.productId);

  if (!product) {
    return next(
      new ErrorResponse(
        `No product with the id of ${req.params.productId}`,
        404
      )
    );
  }

  // Check if user already reviewed the product
  const existingReview = await Review.findOne({
    user: req.user.id,
    product: req.params.productId
  });

  if (existingReview) {
    return next(
      new ErrorResponse(
        `User ${req.user.id} has already reviewed product ${req.params.productId}`,
        400
      )
    );
  }

  const review = await Review.create(req.body);

  // Update product rating
  await updateProductRating(req.params.productId);

  // Invalidate cache for this product's reviews
  cache.del(`product:${req.params.productId}:reviews`);

  res.status(201).json({
    success: true,
    data: review
  });
});

// @desc    Update review
// @route   PUT /api/v1/reviews/:id
// @access  Private
exports.updateReview = asyncHandler(async (req, res, next) => {
  let review = await Review.findById(req.params.id);

  if (!review) {
    return next(
      new ErrorResponse(`No review with the id of ${req.params.id}`, 404)
    );
  }

  // Make sure review belongs to user or user is admin
  if (review.user.toString() !== req.user.id && req.user.role !== 'admin') {
    return next(
      new ErrorResponse(
        `User ${req.user.id} is not authorized to update this review`,
        401
      )
    );
  }

  // Update fields that are allowed to be updated
  const { title, comment, rating } = req.body;
  
  if (title) review.title = title;
  if (comment) review.comment = comment;
  if (rating) review.rating = rating;

  await review.save();

  // Update product rating
  await updateProductRating(review.product);

  // Invalidate cache for this product's reviews
  cache.del(`product:${review.product}:reviews`);

  res.status(200).json({
    success: true,
    data: review
  });
});

// @desc    Delete review
// @route   DELETE /api/v1/reviews/:id
// @access  Private
exports.deleteReview = asyncHandler(async (req, res, next) => {
  const review = await Review.findById(req.params.id);

  if (!review) {
    return next(
      new ErrorResponse(`No review with the id of ${req.params.id}`, 404)
    );
  }

  // Make sure review belongs to user or user is admin
  if (review.user.toString() !== req.user.id && req.user.role !== 'admin') {
    return next(
      new ErrorResponse(
        `User ${req.user.id} is not authorized to delete this review`,
        401
      )
    );
  }

  const productId = review.product;
  
  await review.remove();

  // Update product rating
  await updateProductRating(productId);

  // Invalidate cache for this product's reviews
  cache.del(`product:${productId}:reviews`);

  res.status(200).json({
    success: true,
    data: {}
  });
});

// @desc    Get reviews for the logged in user
// @route   GET /api/v1/reviews/my-reviews
// @access  Private
exports.getMyReviews = asyncHandler(async (req, res, next) => {
  const reviews = await Review.find({ user: req.user.id })
    .populate({
      path: 'product',
      select: 'name image price'
    });

  res.status(200).json({
    success: true,
    count: reviews.length,
    data: reviews
  });
});
// @desc    Get reviews for a specific product
// @route   GET /api/v1/reviews/product/:productId
// @access  Public
exports.getProductReviews = asyncHandler(async (req, res, next) => {
  const cacheKey = `product:${req.params.productId}:reviews`;
  
  // Try to get from cache first
  const cachedData = await cache.get(cacheKey);
  if (cachedData) {
    return res.status(200).json({
      success: true,
      fromCache: true,
      data: JSON.parse(cachedData)
    });
  }

  const reviews = await Review.find({ product: req.params.productId })
    .populate({
      path: 'user',
      select: 'name avatar'
    })
    .sort({ createdAt: -1 });

  // Cache the result
  await cache.set(cacheKey, JSON.stringify(reviews), 3600); // Cache for 1 hour

  res.status(200).json({
    success: true,
    count: reviews.length,
    data: reviews
  });
});

// Helper function to update product rating
const updateProductRating = async (productId) => {
  try {
    const stats = await Review.aggregate([
      {
        $match: { product: productId }
      },
      {
        $group: {
          _id: '$product',
          nRating: { $sum: 1 },
          avgRating: { $avg: '$rating' }
        }
      }
    ]);

    if (stats.length > 0) {
      await Product.findByIdAndUpdate(productId, {
        ratingsQuantity: stats[0].nRating,
        ratingsAverage: stats[0].avgRating
      });
    } else {
      await Product.findByIdAndUpdate(productId, {
        ratingsQuantity: 0,
        ratingsAverage: 4.5 // Default rating if no reviews
      });
    }
  } catch (err) {
    console.error('Error updating product rating:', err);
  }
};
