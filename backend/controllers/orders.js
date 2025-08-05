const ErrorResponse = require('../utils/errorResponse');
const Order = require('../models/Order');
const Product = require('../models/Product');
const asyncHandler = require('../middleware/async');
const sendEmail = require('../utils/sendEmail');

// @desc    Create new order
// @route   POST /api/orders
// @access  Private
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

  // Check if products exist and update their stock
  for (const item of orderItems) {
    const product = await Product.findById(item.product);

    if (!product) {
      return next(
        new ErrorResponse(`Product not found with id of ${item.product}`, 404)
      );
    }

    // Check if product has variants
    if (item.variant) {
      const variant = product.variants.id(item.variant);
      if (!variant) {
        return next(
          new ErrorResponse(
            `Variant not found for product ${product._id}`,
            404
          )
        );
      }
      if (variant.quantity < item.qty) {
        return next(
          new ErrorResponse(
            `Not enough stock for variant ${variant._id}. Only ${variant.quantity} available`,
            400
          )
        );
      }
      // Update variant quantity
      variant.quantity -= item.qty;
    } else {
      // Update main product quantity
      if (product.countInStock < item.qty) {
        return next(
          new ErrorResponse(
            `Not enough stock for product ${product._id}. Only ${product.countInStock} available`,
            400
          )
        );
      }
      product.countInStock -= item.qty;
    }

    // Save the updated product
    await product.save();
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

  // Send order confirmation email
  const orderUrl = `${req.protocol}://${req.get('host')}/order/${createdOrder._id}`;
  
  const message = {
    to: req.user.email,
    subject: 'Order Confirmation',
    html: `
      <h1>Thank you for your order!</h1>
      <p>Your order has been received and is being processed.</p>
      <p>Order ID: ${createdOrder._id}</p>
      <p>Total Amount: $${createdOrder.totalPrice.toFixed(2)}</p>
      <p>You can view your order details <a href="${orderUrl}">here</a>.</p>
    `
  };

  try {
    await sendEmail(message);
  } catch (error) {
    console.error('Failed to send order confirmation email:', error);
  }

  res.status(201).json(createdOrder);
});

// @desc    Get order by ID
// @route   GET /api/orders/:id
// @access  Private
exports.getOrderById = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.id).populate(
    'user',
    'name email'
  );

  if (!order) {
    return next(new ErrorResponse('Order not found', 404));
  }

  // Check if user is authorized to view this order
  if (order.user._id.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
    return next(new ErrorResponse('Not authorized to view this order', 401));
  }

  res.json(order);
});

// @desc    Update order to paid
// @route   PUT /api/orders/:id/pay
// @access  Private
exports.updateOrderToPaid = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.id);

  if (!order) {
    return next(new ErrorResponse('Order not found', 404));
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

  res.json(updatedOrder);
});

// @desc    Update order to delivered
// @route   PUT /api/orders/:id/deliver
// @access  Private/Admin
exports.updateOrderToDelivered = asyncHandler(async (req, res, next) => {
  const order = await Order.findById(req.params.id);

  if (!order) {
    return next(new ErrorResponse('Order not found', 404));
  }

  order.isDelivered = true;
  order.deliveredAt = Date.now();

  const updatedOrder = await order.save();

  res.json(updatedOrder);
});

// @desc    Get logged in user orders
// @route   GET /api/orders/myorders
// @access  Private
exports.getMyOrders = asyncHandler(async (req, res, next) => {
  const orders = await Order.find({ user: req.user._id });
  res.json(orders);
});

// @desc    Get all orders
// @route   GET /api/orders
// @access  Private/Admin
exports.getOrders = asyncHandler(async (req, res, next) => {
  const orders = await Order.find({}).populate('user', 'id name');
  res.json(orders);
});

// @desc    Update order status
// @route   PUT /api/orders/:id/status
// @access  Private/Admin
exports.updateOrderStatus = asyncHandler(async (req, res, next) => {
  const { status, notes } = req.body;
  
  const order = await Order.findById(req.params.id);
  
  if (!order) {
    return next(new ErrorResponse('Order not found', 404));
  }
  
  // Update order status
  order.status = status;
  
  // Add status history
  order.statusHistory.push({
    status,
    notes,
    updatedBy: req.user._id,
    updatedAt: Date.now()
  });
  
  // If order is cancelled, return items to stock
  if (status === 'cancelled' && order.status !== 'cancelled') {
    for (const item of order.orderItems) {
      const product = await Product.findById(item.product);
      
      if (product) {
        if (item.variant) {
          const variant = product.variants.id(item.variant);
          if (variant) {
            variant.quantity += item.qty;
          }
        } else {
          product.countInStock += item.qty;
        }
        await product.save();
      }
    }
  }
  
  await order.save();
  
  // Send status update email to customer
  const statusUpdateMessage = {
    to: order.user.email,
    subject: `Order #${order._id} Status Update`,
    html: `
      <h1>Order Status Updated</h1>
      <p>Your order #${order._id} status has been updated to: <strong>${status}</strong></p>
      ${notes ? `<p>Notes: ${notes}</p>` : ''}
      <p>Thank you for shopping with us!</p>
    `
  };
  
  try {
    await sendEmail(statusUpdateMessage);
  } catch (error) {
    console.error('Failed to send status update email:', error);
  }
  
  res.json(order);
});

// @desc    Get order statistics
// @route   GET /api/orders/stats
// @access  Private/Admin
exports.getOrderStats = asyncHandler(async (req, res, next) => {
  const stats = await Order.aggregate([
    {
      $match: { isPaid: true }
    },
    {
      $group: {
        _id: { $dateToString: { format: '%Y-%m', date: '$createdAt' } },
        numOrders: { $sum: 1 },
        totalSales: { $sum: '$totalPrice' },
        avgOrderValue: { $avg: '$totalPrice' }
      }
    },
    {
      $sort: { _id: 1 }
    }
  ]);
  
  res.json(stats);
});

// @desc    Get sales by product
// @route   GET /api/orders/sales-by-product
// @access  Private/Admin
exports.getSalesByProduct = asyncHandler(async (req, res, next) => {
  const sales = await Order.aggregate([
    { $unwind: '$orderItems' },
    {
      $lookup: {
        from: 'products',
        localField: 'orderItems.product',
        foreignField: '_id',
        as: 'product'
      }
    },
    { $unwind: '$product' },
    {
      $group: {
        _id: '$product._id',
        name: { $first: '$product.name' },
        totalSold: { $sum: '$orderItems.qty' },
        totalRevenue: { $sum: { $multiply: ['$orderItems.qty', '$orderItems.price'] } }
      }
    },
    { $sort: { totalRevenue: -1 } },
    { $limit: 10 }
  ]);
  
  res.json(sales);
});
