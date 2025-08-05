const Order = require('../../models/Order');
const Product = require('../../models/Product');
const ErrorResponse = require('../../utils/errorResponse');
const asyncHandler = require('../../middleware/async');
const redisClient = require('../../utils/redis');

/**
 * @desc    Create new order
 * @route   POST /api/v1/orders
 * @access  Private
 */
exports.createOrder = asyncHandler(async (req, res, next) => {
  const {
    orderItems,
    shippingAddress,
    paymentMethod,
    itemsPrice,
    taxPrice,
    shippingPrice,
    totalPrice,
  } = req.body;

  if (orderItems && orderItems.length === 0) {
    return next(new ErrorResponse('No order items', 400));
  }

  const order = new Order({
    orderItems,
    user: req.user._id,
    shippingAddress,
    paymentMethod,
    itemsPrice,
    taxPrice,
    shippingPrice,
    totalPrice,
  });

  const createdOrder = await order.save();

  // Update product stock
  for (const item of orderItems) {
    const product = await Product.findById(item.product);
    if (product) {
      product.countInStock -= item.qty;
      await product.save();
    }
  }

  // Clear relevant caches
  await redisClient.del('orders');
  await redisClient.del(`user:${req.user._id}:orders`);

  res.status(201).json({
    success: true,
    data: createdOrder,
  });
});

/**
 * @desc    Get order by ID
 * @route   GET /api/v1/orders/:id
 * @access  Private
 */
exports.getOrderById = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.id).populate(
    'user',
    'name email'
  );

  if (!order) {
    return next(
      new ErrorResponse(`Order not found with id of ${req.params.id}`, 404)
    );
  }

  // Make sure user is order owner or admin
  if (order.user._id.toString() !== req.user.id && req.user.role !== 'admin') {
    return next(
      new ErrorResponse(
        `User ${req.user.id} is not authorized to view this order`,
        401
      )
    );
  }

  res.status(200).json({
    success: true,
    data: order,
  });
});

/**
 * @desc    Update order to paid
 * @route   PUT /api/v1/orders/:id/pay
 * @access  Private
 */
exports.updateOrderToPaid = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.id);

  if (!order) {
    return next(
      new ErrorResponse(`Order not found with id of ${req.params.id}`, 404)
    );
  }

  order.isPaid = true;
  order.paidAt = Date.now();
  order.paymentResult = {
    id: req.body.id,
    status: req.body.status,
    update_time: req.body.update_time,
    email_address: req.body.payer.email_address,
  };

  const updatedOrder = await order.save();

  // Clear relevant caches
  await redisClient.del('orders');
  await redisClient.del(`user:${order.user}:orders`);
  await redisClient.del(`order:${order._id}`);

  res.status(200).json({
    success: true,
    data: updatedOrder,
  });
});

/**
 * @desc    Update order to delivered
 * @route   PUT /api/v1/orders/:id/deliver
 * @access  Private/Admin
 */
exports.updateOrderToDelivered = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.id);

  if (!order) {
    return next(
      new ErrorResponse(`Order not found with id of ${req.params.id}`, 404)
    );
  }

  order.isDelivered = true;
  order.deliveredAt = Date.now();

  const updatedOrder = await order.save();

  // Clear relevant caches
  await redisClient.del('orders');
  await redisClient.del(`user:${order.user}:orders`);
  await redisClient.del(`order:${order._id}`);

  res.status(200).json({
    success: true,
    data: updatedOrder,
  });
});

/**
 * @desc    Get logged in user orders
 * @route   GET /api/v1/orders/myorders
 * @access  Private
 */
exports.getMyOrders = asyncHandler(async (req, res, next) => {
  const cacheKey = `user:${req.user._id}:orders`;
  const cachedData = await redisClient.get(cacheKey);
  
  if (cachedData) {
    return res.status(200).json({
      success: true,
      data: JSON.parse(cachedData),
    });
  }

  const orders = await Order.find({ user: req.user._id });
  
  // Cache the result for 1 hour
  await redisClient.set(cacheKey, JSON.stringify(orders), 3600);

  res.status(200).json({
    success: true,
    count: orders.length,
    data: orders,
  });
});

/**
 * @desc    Get all orders
 * @route   GET /api/v1/orders
 * @access  Private/Admin
 */
exports.getOrders = asyncHandler(async (req, res, next) => {
  res.status(200).json(res.advancedResults);
});

/**
 * @desc    Get order statistics
 * @route   GET /api/v1/orders/stats
 * @access  Private/Admin
 */
exports.getOrderStats = asyncHandler(async (req, res, next) => {
  const stats = await Order.aggregate([
    {
      $group: {
        _id: null,
        numOrders: { $sum: 1 },
        totalSales: { $sum: '$totalPrice' },
        avgOrderValue: { $avg: '$totalPrice' },
        minOrder: { $min: '$totalPrice' },
        maxOrder: { $max: '$totalPrice' },
      },
    },
  ]);

  res.status(200).json({
    success: true,
    data: stats[0] || {},
  });
});

/**
 * @desc    Get monthly sales
 * @route   GET /api/v1/orders/monthly-sales
 * @access  Private/Admin
 */
exports.getMonthlySales = asyncHandler(async (req, res, next) => {
  const monthlySales = await Order.aggregate([
    {
      $group: {
        _id: {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' },
        },
        totalSales: { $sum: '$totalPrice' },
        numOrders: { $sum: 1 },
      },
    },
    { $sort: { '_id.year': 1, '_id.month': 1 } },
  ]);

  res.status(200).json({
    success: true,
    data: monthlySales,
  });
});

/**
 * @desc    Get sales by product
 * @route   GET /api/v1/orders/sales-by-product
 * @access  Private/Admin
 */
exports.getSalesByProduct = asyncHandler(async (req, res, next) => {
  const salesByProduct = await Order.aggregate([
    { $unwind: '$orderItems' },
    {
      $group: {
        _id: '$orderItems.name',
        productId: { $first: '$orderItems.product' },
        totalSold: { $sum: '$orderItems.qty' },
        totalRevenue: { $sum: { $multiply: ['$orderItems.price', '$orderItems.qty'] } },
        averagePrice: { $avg: '$orderItems.price' },
      },
    },
    { $sort: { totalSold: -1 } },
  ]);

  res.status(200).json({
    success: true,
    data: salesByProduct,
  });
});

/**
 * @desc    Get top selling products
 * @route   GET /api/v1/orders/top-selling
 * @access  Private/Admin
 */
exports.getTopSellingProducts = asyncHandler(async (req, res, next) => {
  const limit = parseInt(req.query.limit) || 5;

  const topSelling = await Order.aggregate([
    { $unwind: '$orderItems' },
    {
      $group: {
        _id: '$orderItems.product',
        name: { $first: '$orderItems.name' },
        image: { $first: '$orderItems.image' },
        totalSold: { $sum: '$orderItems.qty' },
        totalRevenue: { $sum: { $multiply: ['$orderItems.price', '$orderItems.qty'] } },
      },
    },
    { $sort: { totalSold: -1 } },
    { $limit: limit },
  ]);

  res.status(200).json({
    success: true,
    data: topSelling,
  });
});

/**
 * @desc    Get sales by category
 * @route   GET /api/v1/orders/sales-by-category
 * @access  Private/Admin
 */
exports.getSalesByCategory = asyncHandler(async (req, res, next) => {
  const salesByCategory = await Order.aggregate([
    { $unwind: '$orderItems' },
    {
      $lookup: {
        from: 'products',
        localField: 'orderItems.product',
        foreignField: '_id',
        as: 'product',
      },
    },
    { $unwind: '$product' },
    {
      $group: {
        _id: '$product.category',
        totalSold: { $sum: '$orderItems.qty' },
        totalRevenue: { $sum: { $multiply: ['$orderItems.price', '$orderItems.qty'] } },
        averageOrderValue: { $avg: '$totalPrice' },
      },
    },
    { $sort: { totalRevenue: -1 } },
  ]);

  res.status(200).json({
    success: true,
    data: salesByCategory,
  });
});

/**
 * @desc    Get sales by date range
 * @route   GET /api/v1/orders/sales-by-date
 * @access  Private/Admin
 */
exports.getSalesByDateRange = asyncHandler(async (req, res, next) => {
  const { startDate, endDate, groupBy = 'day' } = req.query;
  
  if (!startDate || !endDate) {
    return next(new ErrorResponse('Please provide startDate and endDate', 400));
  }

  const start = new Date(startDate);
  const end = new Date(endDate);

  // Group by day, week, or month
  let dateFormat = '';
  switch (groupBy.toLowerCase()) {
    case 'week':
      dateFormat = { week: { $week: '$createdAt' }, year: { $year: '$createdAt' } };
      break;
    case 'month':
      dateFormat = { month: { $month: '$createdAt' }, year: { $year: '$createdAt' } };
      break;
    case 'day':
    default:
      dateFormat = { 
        day: { $dayOfMonth: '$createdAt' },
        month: { $month: '$createdAt' },
        year: { $year: '$createdAt' }
      };
  }

  const salesByDate = await Order.aggregate([
    {
      $match: {
        createdAt: { $gte: start, $lte: end },
        isPaid: true,
      },
    },
    {
      $group: {
        _id: dateFormat,
        totalSales: { $sum: '$totalPrice' },
        numOrders: { $sum: 1 },
        averageOrderValue: { $avg: '$totalPrice' },
      },
    },
    { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 } },
  ]);

  res.status(200).json({
    success: true,
    data: salesByDate,
  });
});
