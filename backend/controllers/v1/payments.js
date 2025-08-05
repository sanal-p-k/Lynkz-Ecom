const Stripe = require('stripe');
const ErrorResponse = require('../../utils/errorResponse');
const asyncHandler = require('../../middleware/async');
const Order = require('../../models/Order');
const User = require('../../models/User');
const StoreSettings = require('../../models/StoreSettings');
const { v4: uuidv4 } = require('uuid');

// Initialize Stripe with secret key
const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

/**
 * @desc    Process payment
 * @route   POST /api/v1/payments/process
 * @access  Private
 */
exports.processPayment = asyncHandler(async (req, res, next) => {
  const { orderId, paymentMethodId, savePaymentMethod = false } = req.body;
  
  // Validate input
  if (!orderId || !paymentMethodId) {
    return next(new ErrorResponse('Order ID and payment method ID are required', 400));
  }

  // Get order
  const order = await Order.findById(orderId);
  if (!order) {
    return next(new ErrorResponse('Order not found', 404));
  }

  // Verify order belongs to user or user is admin
  if (order.user.toString() !== req.user.id && req.user.role !== 'admin') {
    return next(new ErrorResponse('Not authorized to process this payment', 401));
  }

  // Get or create Stripe customer
  let customer;
  if (req.user.stripeCustomerId) {
    customer = await stripe.customers.retrieve(req.user.stripeCustomerId);
  } else {
    customer = await stripe.customers.create({
      email: req.user.email,
      name: req.user.name,
      metadata: {
        userId: req.user._id.toString(),
      },
    });
    
    // Save Stripe customer ID to user
    req.user.stripeCustomerId = customer.id;
    await req.user.save();
  }

  // Save payment method if requested
  if (savePaymentMethod) {
    const paymentMethod = await stripe.paymentMethods.attach(paymentMethodId, {
      customer: customer.id,
    });
    
    // Set as default payment method
    await stripe.customers.update(customer.id, {
      invoice_settings: {
        default_payment_method: paymentMethod.id,
      },
    });
  }

  // Create payment intent
  const paymentIntent = await stripe.paymentIntents.create({
    amount: Math.round(order.totalPrice * 100), // Convert to cents
    currency: 'usd',
    customer: customer.id,
    payment_method: paymentMethodId,
    off_session: true,
    confirm: true,
    metadata: {
      orderId: order._id.toString(),
      userId: req.user._id.toString(),
    },
  });

  // Update order with payment information
  order.paymentStatus = 'paid';
  order.paymentMethod = 'card';
  order.paymentDetails = {
    paymentIntentId: paymentIntent.id,
    paymentMethodId: paymentMethodId,
    amount: paymentIntent.amount / 100, // Convert back to dollars
    currency: paymentIntent.currency,
    status: paymentIntent.status,
  };
  
  await order.save();

  res.status(200).json({
    success: true,
    clientSecret: paymentIntent.client_secret,
    data: order,
  });
});

/**
 * @desc    Get payment methods
 * @route   GET /api/v1/payments/methods
 * @access  Private
 */
exports.getPaymentMethods = asyncHandler(async (req, res, next) => {
  if (!req.user.stripeCustomerId) {
    return res.status(200).json({
      success: true,
      data: [],
    });
  }

  const paymentMethods = await stripe.paymentMethods.list({
    customer: req.user.stripeCustomerId,
    type: 'card',
  });

  res.status(200).json({
    success: true,
    data: paymentMethods.data,
  });
});

/**
 * @desc    Add payment method
 * @route   POST /api/v1/payments/methods
 * @access  Private
 */
exports.addPaymentMethod = asyncHandler(async (req, res, next) => {
  const { paymentMethodId } = req.body;
  
  if (!paymentMethodId) {
    return next(new ErrorResponse('Payment method ID is required', 400));
  }

  // Get or create Stripe customer
  let customer;
  if (req.user.stripeCustomerId) {
    customer = await stripe.customers.retrieve(req.user.stripeCustomerId);
  } else {
    customer = await stripe.customers.create({
      email: req.user.email,
      name: req.user.name,
      metadata: {
        userId: req.user._id.toString(),
      },
    });
    
    // Save Stripe customer ID to user
    req.user.stripeCustomerId = customer.id;
    await req.user.save();
  }

  // Attach payment method to customer
  const paymentMethod = await stripe.paymentMethods.attach(paymentMethodId, {
    customer: customer.id,
  });

  // Set as default payment method if no default exists
  if (!customer.invoice_settings?.default_payment_method) {
    await stripe.customers.update(customer.id, {
      invoice_settings: {
        default_payment_method: paymentMethod.id,
      },
    });
  }

  res.status(200).json({
    success: true,
    data: paymentMethod,
  });
});

/**
 * @desc    Remove payment method
 * @route   DELETE /api/v1/payments/methods/:id
 * @access  Private
 */
exports.removePaymentMethod = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  
  if (!req.user.stripeCustomerId) {
    return next(new ErrorResponse('No payment methods found', 404));
  }

  // Get the payment method to verify it belongs to the user
  const paymentMethod = await stripe.paymentMethods.retrieve(id);
  
  if (!paymentMethod || paymentMethod.customer !== req.user.stripeCustomerId) {
    return next(new ErrorResponse('Payment method not found', 404));
  }

  // Detach payment method
  await stripe.paymentMethods.detach(id);

  res.status(200).json({
    success: true,
    data: {},
  });
});

/**
 * @desc    Get payment details
 * @route   GET /api/v1/payments/:id
 * @access  Private
 */
exports.getPayment = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  
  // Find order with this payment
  const order = await Order.findOne({
    'paymentDetails.paymentIntentId': id,
    user: req.user._id,
  });

  if (!order) {
    return next(new ErrorResponse('Payment not found', 404));
  }

  // Get payment intent details from Stripe
  const paymentIntent = await stripe.paymentIntents.retrieve(id);

  res.status(200).json({
    success: true,
    data: {
      order,
      paymentIntent,
    },
  });
});

/**
 * @desc    Refund payment
 * @route   POST /api/v1/payments/:id/refund
 * @access  Private/Admin
 */
exports.refundPayment = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { amount, reason } = req.body;
  
  // Find order with this payment
  const order = await Order.findOne({
    'paymentDetails.paymentIntentId': id,
  });

  if (!order) {
    return next(new ErrorResponse('Payment not found', 404));
  }

  // Create refund
  const refund = await stripe.refunds.create({
    payment_intent: id,
    amount: amount ? Math.round(amount * 100) : undefined, // Convert to cents if amount is provided
    reason: reason || 'requested_by_customer',
    metadata: {
      orderId: order._id.toString(),
      processedBy: req.user._id.toString(),
    },
  });

  // Update order with refund information
  order.refunds = order.refunds || [];
  order.refunds.push({
    refundId: refund.id,
    amount: refund.amount / 100, // Convert back to dollars
    currency: refund.currency,
    reason: refund.reason,
    status: refund.status,
    createdAt: new Date(),
  });
  
  // Update order status if fully refunded
  if (refund.amount >= order.totalPrice * 100) {
    order.status = 'refunded';
  } else {
    order.status = 'partially_refunded';
  }
  
  await order.save();

  res.status(200).json({
    success: true,
    data: {
      refund,
      order,
    },
  });
});

/**
 * @desc    Get payment history
 * @route   GET /api/v1/payments/history/payments
 * @access  Private
 */
exports.getPaymentHistory = asyncHandler(async (req, res, next) => {
  const orders = await Order.find({
    user: req.user._id,
    'paymentDetails.paymentIntentId': { $exists: true },
  }).sort({ createdAt: -1 });

  res.status(200).json({
    success: true,
    count: orders.length,
    data: orders,
  });
});

/**
 * @desc    Setup subscription
 * @route   POST /api/v1/payments/subscriptions
 * @access  Private
 */
exports.setupSubscription = asyncHandler(async (req, res, next) => {
  const { priceId, paymentMethodId } = req.body;
  
  if (!priceId || !paymentMethodId) {
    return next(new ErrorResponse('Price ID and payment method ID are required', 400));
  }

  // Get or create Stripe customer
  let customer;
  if (req.user.stripeCustomerId) {
    customer = await stripe.customers.retrieve(req.user.stripeCustomerId);
  } else {
    customer = await stripe.customers.create({
      email: req.user.email,
      name: req.user.name,
      metadata: {
        userId: req.user._id.toString(),
      },
    });
    
    // Save Stripe customer ID to user
    req.user.stripeCustomerId = customer.id;
    await req.user.save();
  }

  // Attach payment method to customer
  await stripe.paymentMethods.attach(paymentMethodId, {
    customer: customer.id,
  });

  // Set as default payment method
  await stripe.customers.update(customer.id, {
    invoice_settings: {
      default_payment_method: paymentMethodId,
    },
  });

  // Create subscription
  const subscription = await stripe.subscriptions.create({
    customer: customer.id,
    items: [{ price: priceId }],
    expand: ['latest_invoice.payment_intent'],
    metadata: {
      userId: req.user._id.toString(),
    },
  });

  // Save subscription to user
  req.user.subscription = {
    subscriptionId: subscription.id,
    status: subscription.status,
    currentPeriodEnd: new Date(subscription.current_period_end * 1000),
    plan: subscription.items.data[0].price.id,
  };
  
  await req.user.save();

  res.status(200).json({
    success: true,
    data: subscription,
  });
});

/**
 * @desc    Cancel subscription
 * @route   DELETE /api/v1/payments/subscriptions/:id
 * @access  Private
 */
exports.cancelSubscription = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  
  // Verify subscription belongs to user
  if (req.user.subscription?.subscriptionId !== id) {
    return next(new ErrorResponse('Not authorized to cancel this subscription', 401));
  }

  // Cancel subscription at period end
  const subscription = await stripe.subscriptions.update(id, {
    cancel_at_period_end: true,
  });

  // Update user subscription status
  req.user.subscription.status = 'canceled';
  await req.user.save();

  res.status(200).json({
    success: true,
    data: subscription,
  });
});

/**
 * @desc    Update subscription
 * @route   PUT /api/v1/payments/subscriptions/:id
 * @access  Private
 */
exports.updateSubscription = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  const { priceId } = req.body;
  
  if (!priceId) {
    return next(new ErrorResponse('Price ID is required', 400));
  }

  // Verify subscription belongs to user
  if (req.user.subscription?.subscriptionId !== id) {
    return next(new ErrorResponse('Not authorized to update this subscription', 401));
  }

  // Get current subscription
  const subscription = await stripe.subscriptions.retrieve(id);
  
  // Update subscription with new price
  const updatedSubscription = await stripe.subscriptions.update(id, {
    items: [{
      id: subscription.items.data[0].id,
      price: priceId,
    }],
  });

  // Update user subscription
  req.user.subscription.plan = priceId;
  await req.user.save();

  res.status(200).json({
    success: true,
    data: updatedSubscription,
  });
});

/**
 * @desc    Get subscription details
 * @route   GET /api/v1/payments/subscriptions/:id
 * @access  Private
 */
exports.getSubscriptionDetails = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  
  // Verify subscription belongs to user
  if (req.user.subscription?.subscriptionId !== id && req.user.role !== 'admin') {
    return next(new ErrorResponse('Not authorized to view this subscription', 401));
  }

  const subscription = await stripe.subscriptions.retrieve(id, {
    expand: ['customer', 'latest_invoice.payment_intent'],
  });

  res.status(200).json({
    success: true,
    data: subscription,
  });
});

/**
 * @desc    Get transaction history
 * @route   GET /api/v1/payments/transactions
 * @access  Private/Admin
 */
exports.getTransactionHistory = asyncHandler(async (req, res, next) => {
  const { limit = 10, startingAfter } = req.query;
  
  const transactions = await stripe.charges.list({
    limit: parseInt(limit, 10),
    starting_after: startingAfter,
  });

  res.status(200).json({
    success: true,
    data: transactions.data,
  });
});

/**
 * @desc    Get payouts
 * @route   GET /api/v1/payments/payouts
 * @access  Private/Admin
 */
exports.getPayouts = asyncHandler(async (req, res, next) => {
  const { limit = 10, startingAfter } = req.query;
  
  const payouts = await stripe.payouts.list({
    limit: parseInt(limit, 10),
    starting_after: startingAfter,
  });

  res.status(200).json({
    success: true,
    data: payouts.data,
  });
});

/**
 * @desc    Request payout
 * @route   POST /api/v1/payments/payouts/request
 * @access  Private/Admin
 */
exports.requestPayout = asyncHandler(async (req, res, next) => {
  const { amount, currency = 'usd' } = req.body;
  
  if (!amount) {
    return next(new ErrorResponse('Amount is required', 400));
  }

  // Create transfer to external account
  const payout = await stripe.payouts.create({
    amount: Math.round(amount * 100), // Convert to cents
    currency: currency.toLowerCase(),
    metadata: {
      requestedBy: req.user._id.toString(),
    },
  });

  res.status(200).json({
    success: true,
    data: payout,
  });
});

/**
 * @desc    Get invoices
 * @route   GET /api/v1/payments/invoices
 * @access  Private/Admin
 */
exports.getInvoices = asyncHandler(async (req, res, next) => {
  const { limit = 10, startingAfter } = req.query;
  
  const invoices = await stripe.invoices.list({
    limit: parseInt(limit, 10),
    starting_after: startingAfter,
  });

  res.status(200).json({
    success: true,
    data: invoices.data,
  });
});

/**
 * @desc    Get invoice by ID
 * @route   GET /api/v1/payments/invoices/:id
 * @access  Private/Admin
 */
exports.getInvoice = asyncHandler(async (req, res, next) => {
  const { id } = req.params;
  
  const invoice = await stripe.invoices.retrieve(id);

  res.status(200).json({
    success: true,
    data: invoice,
  });
});
