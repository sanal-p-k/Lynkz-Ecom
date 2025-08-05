const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const Order = require('../models/Order');
const ErrorResponse = require('../utils/errorResponse');
const asyncHandler = require('../middleware/async');

// @desc    Create payment intent
// @route   POST /api/payments/create-payment-intent
// @access  Private
exports.createPaymentIntent = asyncHandler(async (req, res, next) => {
  const { orderId } = req.body;

  // Validate order exists
  const order = await Order.findById(orderId);
  if (!order) {
    return next(new ErrorResponse('Order not found', 404));
  }

  // Check if order belongs to user
  if (order.user.toString() !== req.user.id) {
    return next(
      new ErrorResponse('Not authorized to pay for this order', 401)
    );
  }

  // Check if order is already paid
  if (order.isPaid) {
    return next(new ErrorResponse('Order has already been paid', 400));
  }

  // Create a PaymentIntent with the order amount and currency
  const paymentIntent = await stripe.paymentIntents.create({
    amount: Math.round(order.totalPrice * 100), // Convert to cents
    currency: 'usd',
    metadata: { integration_check: 'accept_a_payment', orderId: order._id.toString() },
    description: `Order #${order._id}`,
    shipping: order.shippingAddress ? {
      name: order.user.name,
      address: {
        line1: order.shippingAddress.address,
        city: order.shippingAddress.city,
        postal_code: order.shippingAddress.postalCode,
        country: order.shippingAddress.country,
      },
    } : undefined,
  });

  // Update order with payment intent ID
  order.paymentIntentId = paymentIntent.id;
  await order.save();

  res.status(200).json({
    success: true,
    clientSecret: paymentIntent.client_secret,
    orderId: order._id
  });
});

// @desc    Handle Stripe webhook events
// @route   POST /api/payments/webhook
// @access  Public
exports.webhook = async (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (err) {
    console.error(`Webhook Error: ${err.message}`);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Handle the event
  switch (event.type) {
    case 'payment_intent.succeeded':
      const paymentIntent = event.data.object;
      await handlePaymentIntentSucceeded(paymentIntent);
      break;
    case 'payment_intent.payment_failed':
      const paymentFailed = event.data.object;
      await handlePaymentFailed(paymentFailed);
      break;
    case 'charge.refunded':
      const refund = event.data.object;
      await handleRefund(refund);
      break;
    // ... handle other event types
    default:
      console.log(`Unhandled event type ${event.type}`);
  }

  // Return a 200 response to acknowledge receipt of the event
  res.json({ received: true });
};

// Handle successful payment
const handlePaymentIntentSucceeded = async (paymentIntent) => {
  // Find the order
  const order = await Order.findOne({ paymentIntentId: paymentIntent.id });
  
  if (!order) {
    console.error(`Order not found for payment intent: ${paymentIntent.id}`);
    return;
  }

  // Update order status
  order.isPaid = true;
  order.paidAt = Date.now();
  order.paymentResult = {
    id: paymentIntent.id,
    status: paymentIntent.status,
    update_time: new Date().toISOString(),
    email_address: paymentIntent.receipt_email,
  };
  
  // Add status history
  order.statusHistory.push({
    status: 'paid',
    notes: 'Payment received',
    updatedAt: Date.now()
  });

  await order.save();
  
  // Send order confirmation email (implement this function)
  // await sendOrderConfirmationEmail(order);
};

// Handle failed payment
const handlePaymentFailed = async (paymentIntent) => {
  // Find the order
  const order = await Order.findOne({ paymentIntentId: paymentIntent.id });
  
  if (!order) {
    console.error(`Order not found for payment intent: ${paymentIntent.id}`);
    return;
  }
  
  // Add status history
  order.statusHistory.push({
    status: 'payment_failed',
    notes: paymentIntent.last_payment_error?.message || 'Payment failed',
    updatedAt: Date.now()
  });
  
  await order.save();
  
  // Send payment failed email (implement this function)
  // await sendPaymentFailedEmail(order, paymentIntent.last_payment_error?.message);
};

// Handle refund
const handleRefund = async (charge) => {
  // Find the order
  const order = await Order.findOne({ 'paymentResult.id': charge.payment_intent });
  
  if (!order) {
    console.error(`Order not found for payment intent: ${charge.payment_intent}`);
    return;
  }
  
  // Update order status
  order.status = 'refunded';
  order.isPaid = false;
  order.refundedAt = Date.now();
  
  // Add status history
  order.statusHistory.push({
    status: 'refunded',
    notes: `Refund processed: ${charge.id}`,
    updatedAt: Date.now()
  });
  
  await order.save();
  
  // Return items to inventory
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
  
  // Send refund confirmation email (implement this function)
  // await sendRefundConfirmationEmail(order, charge.amount / 100);
};

// @desc    Process refund for an order
// @route   POST /api/payments/refund/:orderId
// @access  Private/Admin
exports.processRefund = asyncHandler(async (req, res, next) => {
  const { amount, reason } = req.body;
  
  // Find the order
  const order = await Order.findById(req.params.orderId);
  
  if (!order) {
    return next(new ErrorResponse('Order not found', 404));
  }
  
  // Check if order is paid
  if (!order.isPaid) {
    return next(new ErrorResponse('Order has not been paid', 400));
  }
  
  // Check if order is already refunded
  if (order.status === 'refunded') {
    return next(new ErrorResponse('Order has already been refunded', 400));
  }
  
  try {
    // Create refund in Stripe
    const refund = await stripe.refunds.create({
      payment_intent: order.paymentIntentId,
      amount: amount ? Math.round(amount * 100) : undefined, // Convert to cents
      reason: reason || 'requested_by_customer',
      metadata: {
        orderId: order._id.toString(),
        processedBy: req.user.id
      }
    });
    
    // Update order status
    order.status = 'refunded';
    order.isPaid = false;
    order.refundedAt = Date.now();
    order.refund = {
      id: refund.id,
      amount: refund.amount / 100, // Convert back to dollars
      currency: refund.currency,
      reason: refund.reason,
      status: refund.status,
      created: new Date(refund.created * 1000),
      processedBy: req.user.id
    };
    
    // Add status history
    order.statusHistory.push({
      status: 'refunded',
      notes: `Refund processed: ${refund.id}. Amount: ${refund.amount / 100} ${refund.currency}. Reason: ${reason || 'Not specified'}`,
      updatedBy: req.user.id,
      updatedAt: Date.now()
    });
    
    await order.save();
    
    // Return items to inventory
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
    
    // Send refund confirmation email (implement this function)
    // await sendRefundConfirmationEmail(order, refund.amount / 100);
    
    res.status(200).json({
      success: true,
      data: order
    });
    
  } catch (error) {
    console.error('Refund error:', error);
    return next(new ErrorResponse('Error processing refund', 500));
  }
});

// @desc    Get payment methods for a customer
// @route   GET /api/payments/methods
// @access  Private
exports.getPaymentMethods = asyncHandler(async (req, res, next) => {
  // In a real app, you would have a customer ID stored for each user
  // For this example, we'll use the user's email as the customer ID
  let customer;
  
  try {
    // Try to find existing customer
    const customers = await stripe.customers.list({
      email: req.user.email,
      limit: 1
    });
    
    if (customers.data.length > 0) {
      customer = customers.data[0];
    } else {
      // Create a new customer if not exists
      customer = await stripe.customers.create({
        email: req.user.email,
        name: req.user.name,
        metadata: {
          userId: req.user._id.toString()
        }
      });
    }
    
    // Get payment methods for the customer
    const paymentMethods = await stripe.paymentMethods.list({
      customer: customer.id,
      type: 'card',
    });
    
    res.status(200).json({
      success: true,
      data: paymentMethods.data
    });
    
  } catch (error) {
    console.error('Error fetching payment methods:', error);
    return next(new ErrorResponse('Error fetching payment methods', 500));
  }
});

// @desc    Create setup intent for saving payment method
// @route   POST /api/payments/setup-intent
// @access  Private
exports.createSetupIntent = asyncHandler(async (req, res, next) => {
  try {
    // In a real app, you would have a customer ID stored for each user
    // For this example, we'll create a customer if not exists
    let customer;
    const customers = await stripe.customers.list({
      email: req.user.email,
      limit: 1
    });
    
    if (customers.data.length > 0) {
      customer = customers.data[0];
    } else {
      customer = await stripe.customers.create({
        email: req.user.email,
        name: req.user.name,
        metadata: {
          userId: req.user._id.toString()
        }
      });
    }
    
    // Create a SetupIntent for the customer
    const setupIntent = await stripe.setupIntents.create({
      customer: customer.id,
      payment_method_types: ['card'],
      usage: 'off_session',
      metadata: {
        userId: req.user._id.toString()
      }
    });
    
    res.status(200).json({
      success: true,
      clientSecret: setupIntent.client_secret
    });
    
  } catch (error) {
    console.error('Error creating setup intent:', error);
    return next(new ErrorResponse('Error setting up payment method', 500));
  }
});
