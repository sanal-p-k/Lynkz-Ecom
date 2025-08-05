const express = require('express');
const router = express.Router();
const {
  processPayment,
  getPaymentMethods,
  addPaymentMethod,
  removePaymentMethod,
  getPayment,
  refundPayment,
  getPaymentHistory,
  setupSubscription,
  cancelSubscription,
  updateSubscription,
  getSubscriptionDetails,
  getTransactionHistory,
  getPayouts,
  requestPayout,
  getInvoices,
  getInvoice
} = require('../../controllers/v1/payments');
const { protect, authorize } = require('../../middleware/authMiddleware');

// Public routes - none

// Protected routes (require authentication)
router.use(protect);

// Payment processing
router.post('/process', processPayment);
router.get('/methods', getPaymentMethods);
router.post('/methods', addPaymentMethod);
router.delete('/methods/:id', removePaymentMethod);
router.get('/:id', getPayment);
router.post('/:id/refund', authorize('admin'), refundPayment);
router.get('/history/payments', getPaymentHistory);

// Subscription management
router.post('/subscriptions', setupSubscription);
router.delete('/subscriptions/:id', cancelSubscription);
router.put('/subscriptions/:id', updateSubscription);
router.get('/subscriptions/:id', getSubscriptionDetails);

// Transaction and payout management (admin only)
router.use(authorize('admin'));
router.get('/transactions', getTransactionHistory);
router.get('/payouts', getPayouts);
router.post('/payouts/request', requestPayout);
router.get('/invoices', getInvoices);
router.get('/invoices/:id', getInvoice);

module.exports = router;
