const express = require('express');
const router = express.Router();
const {
  createPaymentIntent,
  webhook,
  processRefund,
  getPaymentMethods,
  createSetupIntent
} = require('../controllers/payments');

const { protect, authorize } = require('../middleware/authMiddleware');

// Webhook endpoint must be public (Stripe will call this)
router.post('/webhook', express.raw({ type: 'application/json' }), webhook);

// Protected routes (user must be logged in)
router.use(protect);

// Create payment intent
router.post('/create-payment-intent', createPaymentIntent);

// Get user's payment methods
router.get('/methods', getPaymentMethods);

// Create setup intent for saving payment methods
router.post('/setup-intent', createSetupIntent);

// Admin routes
router.use(authorize('admin'));

// Process refund
router.post('/refund/:orderId', processRefund);

module.exports = router;
